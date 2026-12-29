//! Running cost per km. Each cost item (oil, tyres, insurance ...) costs cost_rs and
//! lasts interval_km, so it adds cost_rs / interval_km to every km. Their sum, plus
//! fuel if it is turned on, is the rate per km. Each trip's km times that rate is its
//! running cost, and the month's total is the money to set aside.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, put},
    Json, Router,
};
use chrono::Utc;
use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use super::fuel_prices::price_on;
use super::vehicles::{ensure_vehicle, owned_by};
use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{
    CostItem, CostItemInput, CostItemRate, DateFilter, FuelRate, RunningCost, RunningCostSettings,
    Trip, TripCost,
};
use crate::state::AppState;

const COLUMNS: &str = "id, vehicle_id, name, cost_rs, interval_km, enabled, sort_order, created_at";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/vehicles/{id}/cost-items",
            get(list_items).post(create_item),
        )
        .route("/api/cost-items/{id}", put(update_item).delete(remove_item))
        .route(
            "/api/vehicles/{id}/running-cost/settings",
            get(get_settings).put(save_settings),
        )
        .route("/api/vehicles/{id}/running-cost", get(running_cost))
}

async fn fetch_items(pool: &PgPool, vehicle_id: Uuid) -> AppResult<Vec<CostItem>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM cost_items WHERE vehicle_id = $1 ORDER BY sort_order, created_at"
    );
    Ok(sqlx::query_as::<_, CostItem>(&sql)
        .bind(vehicle_id)
        .fetch_all(pool)
        .await?)
}

async fn list_items(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
) -> AppResult<Json<Vec<CostItem>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    fetch_items(&pool, vehicle_id).await.map(Json)
}

async fn create_item(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Json(input): Json<CostItemInput>,
) -> AppResult<(StatusCode, Json<CostItem>)> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let input = input.cleaned()?;
    let sql = format!(
        "INSERT INTO cost_items (vehicle_id, name, cost_rs, interval_km, enabled, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING {COLUMNS}"
    );
    let row = sqlx::query_as::<_, CostItem>(&sql)
        .bind(vehicle_id)
        .bind(&input.name)
        .bind(input.cost_rs)
        .bind(input.interval_km)
        .bind(input.enabled)
        .bind(input.sort_order)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update_item(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<CostItemInput>,
) -> AppResult<Json<CostItem>> {
    let input = input.cleaned()?;
    let sql = format!(
        "UPDATE cost_items
         SET name = $2, cost_rs = $3, interval_km = $4, enabled = $5, sort_order = $6
         WHERE id = $1 AND {owned}
         RETURNING {COLUMNS}",
        owned = owned_by(7)
    );
    sqlx::query_as::<_, CostItem>(&sql)
        .bind(id)
        .bind(&input.name)
        .bind(input.cost_rs)
        .bind(input.interval_km)
        .bind(input.enabled)
        .bind(input.sort_order)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("cost item"))
}

async fn remove_item(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let sql = format!("DELETE FROM cost_items WHERE id = $1 AND {}", owned_by(2));
    let result = sqlx::query(&sql)
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("cost item"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn fetch_settings(pool: &PgPool, vehicle_id: Uuid) -> AppResult<RunningCostSettings> {
    let row = sqlx::query_as::<_, RunningCostSettings>(
        "SELECT include_fuel, fuel_price_per_l, km_per_l
         FROM running_cost_settings WHERE vehicle_id = $1",
    )
    .bind(vehicle_id)
    .fetch_optional(pool)
    .await?;
    Ok(row.unwrap_or_default())
}

async fn get_settings(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
) -> AppResult<Json<RunningCostSettings>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    fetch_settings(&pool, vehicle_id).await.map(Json)
}

async fn save_settings(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Json(input): Json<RunningCostSettings>,
) -> AppResult<Json<RunningCostSettings>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    input.check()?;
    let row = sqlx::query_as::<_, RunningCostSettings>(
        "INSERT INTO running_cost_settings (vehicle_id, include_fuel, fuel_price_per_l, km_per_l)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (vehicle_id) DO UPDATE
         SET include_fuel = EXCLUDED.include_fuel,
             fuel_price_per_l = EXCLUDED.fuel_price_per_l,
             km_per_l = EXCLUDED.km_per_l,
             updated_at = now()
         RETURNING include_fuel, fuel_price_per_l, km_per_l",
    )
    .bind(vehicle_id)
    .bind(input.include_fuel)
    .bind(input.fuel_price_per_l)
    .bind(input.km_per_l)
    .fetch_one(&pool)
    .await?;
    Ok(Json(row))
}

/// Average km/L from the vehicle's fill-ups: km between fill-ups divided by the litres
/// put in at the later fill-up (assumes a full tank each time). None with fewer than two.
async fn km_per_l_from_fills(pool: &PgPool, vehicle_id: Uuid) -> AppResult<Option<Decimal>> {
    let row: (Option<i64>, Option<Decimal>) = sqlx::query_as(
        "SELECT SUM(km_since_last)::bigint,
                SUM(litres) FILTER (WHERE km_since_last IS NOT NULL)
         FROM (
             SELECT litres,
                    odometer_km - LAG(odometer_km) OVER (ORDER BY odometer_km, date, created_at)
                        AS km_since_last
             FROM fuel_logs WHERE vehicle_id = $1
         ) AS f",
    )
    .bind(vehicle_id)
    .fetch_one(pool)
    .await?;
    Ok(match row {
        (Some(km), Some(litres)) if km > 0 && litres > Decimal::ZERO => {
            Some((Decimal::from(km) / litres).round_dp(2))
        }
        _ => None,
    })
}

async fn running_cost(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(range): Query<DateFilter>,
) -> AppResult<Json<RunningCost>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    if let (Some(from), Some(to)) = (range.from, range.to) {
        if from > to {
            return Err(AppError::BadRequest("from must be on or before to".into()));
        }
    }

    let items = fetch_items(&pool, vehicle_id).await?;
    let settings = fetch_settings(&pool, vehicle_id).await?;

    // Fuel numbers are only looked up when fuel is turned on.
    let mut fuel = FuelInputs::default();
    if settings.include_fuel {
        fuel.price = match settings.fuel_price_per_l {
            Some(p) => Some((p, "manual", None)),
            None => {
                let fuel_type: String =
                    sqlx::query_scalar("SELECT default_fuel_type FROM vehicles WHERE id = $1")
                        .bind(vehicle_id)
                        .fetch_one(&pool)
                        .await?;
                let on = range.to.unwrap_or_else(|| Utc::now().date_naive());
                price_on(&pool, &fuel_type, on)
                    .await?
                    .map(|(p, since)| (p, "table", Some(since)))
            }
        };
        fuel.km_per_l = match settings.km_per_l {
            Some(k) => Some((k, "manual")),
            None => km_per_l_from_fills(&pool, vehicle_id)
                .await?
                .map(|k| (k, "fill_ups")),
        };
    }

    let trips = sqlx::query_as::<_, Trip>(
        "SELECT id, vehicle_id, date, route, odometer_start_km, odometer_end_km, km, created_at
         FROM trips
         WHERE vehicle_id = $1
           AND ($2::date IS NULL OR date >= $2)
           AND ($3::date IS NULL OR date <= $3)
         ORDER BY date, odometer_start_km",
    )
    .bind(vehicle_id)
    .bind(range.from)
    .bind(range.to)
    .fetch_all(&pool)
    .await?;

    Ok(Json(work_out(
        vehicle_id, range, settings, items, fuel, trips,
    )))
}

/// Fuel price (with source and start date) and km/L (with source), when known.
#[derive(Default)]
struct FuelInputs {
    price: Option<(Decimal, &'static str, Option<chrono::NaiveDate>)>,
    km_per_l: Option<(Decimal, &'static str)>,
}

/// The maths, kept apart from the database so it can be tested.
fn work_out(
    vehicle_id: Uuid,
    range: DateFilter,
    settings: RunningCostSettings,
    items: Vec<CostItem>,
    fuel: FuelInputs,
    trips: Vec<Trip>,
) -> RunningCost {
    let items: Vec<CostItemRate> = items
        .into_iter()
        .map(|i| CostItemRate {
            per_km_rs: (i.cost_rs / Decimal::from(i.interval_km)).round_dp(4),
            id: i.id,
            name: i.name,
            cost_rs: i.cost_rs,
            interval_km: i.interval_km,
            enabled: i.enabled,
        })
        .collect();
    // Summed before rounding, so many small items don't drift.
    let items_per_km: Decimal = items
        .iter()
        .filter(|i| i.enabled)
        .map(|i| i.cost_rs / Decimal::from(i.interval_km))
        .sum();

    let fuel_per_km = match (settings.include_fuel, fuel.price, fuel.km_per_l) {
        (true, Some((p, _, _)), Some((k, _))) => Some(p / k),
        _ => None,
    };
    let fuel_rate = FuelRate {
        included: settings.include_fuel,
        price_per_l: fuel.price.map(|(p, _, _)| p),
        price_source: fuel.price.map(|(_, s, _)| s),
        price_since: fuel.price.and_then(|(_, _, d)| d),
        km_per_l: fuel.km_per_l.map(|(k, _)| k),
        km_per_l_source: fuel.km_per_l.map(|(_, s)| s),
        per_km_rs: fuel_per_km.map(|f| f.round_dp(2)),
    };

    let rate = (items_per_km + fuel_per_km.unwrap_or(Decimal::ZERO)).round_dp(2);
    let trips: Vec<TripCost> = trips
        .into_iter()
        .map(|t| TripCost {
            cost_rs: (Decimal::from(t.km) * rate).round_dp(2),
            id: t.id,
            date: t.date,
            route: t.route,
            odometer_start_km: t.odometer_start_km,
            odometer_end_km: t.odometer_end_km,
            km: t.km,
        })
        .collect();
    let total_km: i64 = trips.iter().map(|t| i64::from(t.km)).sum();
    let total_cost: Decimal = trips.iter().map(|t| t.cost_rs).sum();

    RunningCost {
        vehicle_id,
        from: range.from,
        to: range.to,
        settings,
        items,
        items_per_km_rs: items_per_km.round_dp(4),
        fuel: fuel_rate,
        rate_per_km_rs: rate,
        trips,
        total_km,
        total_cost_rs: total_cost,
        set_aside_rs: total_cost,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn item(name: &str, cost: i64, every: i32, enabled: bool) -> CostItem {
        CostItem {
            id: Uuid::new_v4(),
            vehicle_id: Uuid::nil(),
            name: name.into(),
            cost_rs: Decimal::from(cost),
            interval_km: every,
            enabled,
            sort_order: 0,
            created_at: Utc::now(),
        }
    }

    fn trip(start: i32, end: i32) -> Trip {
        Trip {
            id: Uuid::new_v4(),
            vehicle_id: Uuid::nil(),
            date: NaiveDate::from_ymd_opt(2026, 12, 1).unwrap(),
            route: None,
            odometer_start_km: start,
            odometer_end_km: end,
            km: end - start,
            created_at: Utc::now(),
        }
    }

    fn no_range() -> DateFilter {
        DateFilter {
            from: None,
            to: None,
        }
    }

    #[test]
    fn adds_cost_per_km_of_each_item_and_prices_trips() {
        let items = vec![
            item("Oil", 12_500, 5_000, true),     // 2.50 a km
            item("Tyres", 100_000, 35_000, true), // 2.857... a km
            item("Wipers", 8_500, 20_000, false), // off, not counted
        ];
        let r = work_out(
            Uuid::nil(),
            no_range(),
            RunningCostSettings::default(),
            items,
            FuelInputs::default(),
            vec![trip(1_000, 1_100), trip(1_100, 1_150)],
        );
        assert_eq!(r.items[0].per_km_rs, Decimal::new(25, 1));
        assert_eq!(r.rate_per_km_rs, Decimal::new(536, 2)); // 5.357 -> 5.36
        assert_eq!(r.trips[0].cost_rs, Decimal::from(536));
        assert_eq!(r.trips[1].cost_rs, Decimal::from(268));
        assert_eq!(r.total_km, 150);
        assert_eq!(r.total_cost_rs, Decimal::from(804));
        assert_eq!(r.set_aside_rs, r.total_cost_rs);
        assert_eq!(r.fuel.per_km_rs, None);
    }

    #[test]
    fn fuel_counts_only_when_turned_on_and_known() {
        let fuel = || FuelInputs {
            price: Some((Decimal::from(314), "manual", None)),
            km_per_l: Some((Decimal::from(14), "manual")),
        };
        let on = RunningCostSettings {
            include_fuel: true,
            ..Default::default()
        };
        let r = work_out(
            Uuid::nil(),
            no_range(),
            on,
            vec![],
            fuel(),
            vec![trip(0, 10)],
        );
        assert_eq!(r.fuel.per_km_rs, Some(Decimal::new(2243, 2)));
        assert_eq!(r.rate_per_km_rs, Decimal::new(2243, 2));
        assert_eq!(r.trips[0].cost_rs, Decimal::new(2243, 1));

        let missing = FuelInputs {
            km_per_l: None,
            ..fuel()
        };
        let on = RunningCostSettings {
            include_fuel: true,
            ..Default::default()
        };
        let r = work_out(Uuid::nil(), no_range(), on, vec![], missing, vec![]);
        assert_eq!((r.fuel.per_km_rs, r.rate_per_km_rs), (None, Decimal::ZERO));
    }

    #[test]
    fn empty_list_costs_nothing() {
        let r = work_out(
            Uuid::nil(),
            no_range(),
            RunningCostSettings::default(),
            vec![],
            FuelInputs::default(),
            vec![trip(5, 50)],
        );
        assert_eq!(r.rate_per_km_rs, Decimal::ZERO);
        assert_eq!(r.total_cost_rs, Decimal::ZERO);
    }
}
