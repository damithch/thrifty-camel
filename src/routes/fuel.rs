//! Fuel fill-ups for a vehicle. Usually the rupee value is sent and litres are worked
//! out from the fuel price on that date. Also gives km since last fill-up and km/L.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, put},
    Json, Router,
};
use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use super::fuel_prices::price_on;
use super::vehicles::{ensure_vehicle, owned_by};
use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{normalize_fuel_type, DateFilter, FuelInput, FuelLog};
use crate::state::AppState;

const COLUMNS: &str = "id, vehicle_id, date, station, odometer_km, fuel_type, litres, \
                       price_per_l, value_rs, price_source, created_at";

/// Every fill-up of a vehicle with km since the previous one (by odometer)
/// and km per litre. $1 = vehicle. The outer query picks which rows to return.
fn with_stats(outer_where: &str) -> String {
    format!(
        "SELECT {COLUMNS}, km_since_last,
                ROUND(km_since_last::numeric / NULLIF(litres, 0), 2) AS km_per_l
         FROM (
             SELECT {COLUMNS},
                    odometer_km - LAG(odometer_km) OVER (ORDER BY odometer_km, date, created_at)
                        AS km_since_last
             FROM fuel_logs WHERE vehicle_id = $1
         ) AS f
         WHERE {outer_where}"
    )
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/vehicles/{id}/fuel", get(list).post(create))
        .route("/api/fuel/{id}", put(update).delete(remove))
}

/// Given any two of litres, price per litre and value, returns all three.
/// If all three are sent, they are kept as sent.
fn work_out_amounts(
    litres: Option<Decimal>,
    price: Option<Decimal>,
    value: Option<Decimal>,
) -> AppResult<(Decimal, Decimal, Decimal)> {
    let above_zero = |d: Decimal| d > Decimal::ZERO;
    match (litres, price, value) {
        (Some(l), Some(p), v) if above_zero(l) && above_zero(p) => {
            Ok((l, p, v.unwrap_or_else(|| (l * p).round_dp(2))))
        }
        (Some(l), None, Some(v)) if above_zero(l) && above_zero(v) => {
            Ok((l, (v / l).round_dp(2), v))
        }
        (None, Some(p), Some(v)) if above_zero(p) && above_zero(v) => {
            Ok(((v / p).round_dp(3), p, v))
        }
        _ => Err(AppError::BadRequest(
            "send value_rs (and optionally price_per_l or litres), each above zero".into(),
        )),
    }
}

/// A fill-up after checking, with all three amounts filled in.
struct CheckedFuel {
    litres: Decimal,
    price: Decimal,
    value: Decimal,
    price_source: &'static str,
    station: Option<String>,
    fuel_type: &'static str,
}

/// Checks a fill-up. fallback_fuel is the vehicle's default (new fill-up)
/// or the entry's current fuel (edit), used when fuel_type isn't sent.
/// With only value_rs sent, the price for that fuel on that date comes from
/// fuel prices by date, and litres are worked out from it.
async fn check(pool: &PgPool, input: &FuelInput, fallback_fuel: &str) -> AppResult<CheckedFuel> {
    if input.odometer_km < 0 {
        return Err(AppError::BadRequest(
            "odometer_km cannot be negative".into(),
        ));
    }
    if input.value_rs.is_some_and(|v| v < Decimal::ZERO) {
        return Err(AppError::BadRequest("value_rs cannot be negative".into()));
    }
    let fuel_type = match input
        .fuel_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(sent) => normalize_fuel_type(sent)?,
        None => normalize_fuel_type(fallback_fuel)?,
    };

    let (price, price_source) = match (input.price_per_l, input.litres) {
        (None, None) => {
            let (price, _) = price_on(pool, fuel_type, input.date)
                .await?
                .ok_or_else(|| {
                    AppError::BadRequest(format!(
                        "there is no {fuel_type} price for {} in fuel prices by date; \
                     send price_per_l or ask an admin to add the price",
                        input.date
                    ))
                })?;
            (Some(price), "table")
        }
        (price, _) => (price, "manual"),
    };
    let (litres, price, value) = work_out_amounts(input.litres, price, input.value_rs)?;

    let station = input
        .station
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    Ok(CheckedFuel {
        litres,
        price,
        value,
        price_source,
        station,
        fuel_type,
    })
}

/// One fill-up with its km since last and km/L.
async fn fetch_with_stats(pool: &PgPool, vehicle_id: Uuid, id: Uuid) -> AppResult<FuelLog> {
    let sql = with_stats("id = $2");
    sqlx::query_as::<_, FuelLog>(&sql)
        .bind(vehicle_id)
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound("fuel entry"))
}

async fn list(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(filter): Query<DateFilter>,
) -> AppResult<Json<Vec<FuelLog>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    // The date filter is applied after km since last is worked out,
    // so the first fill-up in the range still gets its km.
    let sql = format!(
        "{} ORDER BY date DESC, odometer_km DESC",
        with_stats("($2::date IS NULL OR date >= $2) AND ($3::date IS NULL OR date <= $3)")
    );
    let rows = sqlx::query_as::<_, FuelLog>(&sql)
        .bind(vehicle_id)
        .bind(filter.from)
        .bind(filter.to)
        .fetch_all(&pool)
        .await?;
    Ok(Json(rows))
}

async fn create(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Json(input): Json<FuelInput>,
) -> AppResult<(StatusCode, Json<FuelLog>)> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let default_fuel: String =
        sqlx::query_scalar("SELECT default_fuel_type FROM vehicles WHERE id = $1")
            .bind(vehicle_id)
            .fetch_one(&pool)
            .await?;
    let c = check(&pool, &input, &default_fuel).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO fuel_logs (vehicle_id, date, station, odometer_km, fuel_type,
                                litres, price_per_l, value_rs, price_source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id",
    )
    .bind(vehicle_id)
    .bind(input.date)
    .bind(&c.station)
    .bind(input.odometer_km)
    .bind(c.fuel_type)
    .bind(c.litres)
    .bind(c.price)
    .bind(c.value)
    .bind(c.price_source)
    .fetch_one(&pool)
    .await?;
    let row = fetch_with_stats(&pool, vehicle_id, id).await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<FuelInput>,
) -> AppResult<Json<FuelLog>> {
    // Find the entry (only if it's the user's) to know its vehicle and current fuel.
    let sql = format!(
        "SELECT vehicle_id, fuel_type FROM fuel_logs WHERE id = $1 AND {}",
        owned_by(2)
    );
    let (vehicle_id, current_fuel): (Uuid, String) = sqlx::query_as(&sql)
        .bind(id)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .ok_or(AppError::NotFound("fuel entry"))?;
    let c = check(&pool, &input, &current_fuel).await?;
    sqlx::query(
        "UPDATE fuel_logs
         SET date = $2, station = $3, odometer_km = $4, fuel_type = $5,
             litres = $6, price_per_l = $7, value_rs = $8, price_source = $9
         WHERE id = $1",
    )
    .bind(id)
    .bind(input.date)
    .bind(&c.station)
    .bind(input.odometer_km)
    .bind(c.fuel_type)
    .bind(c.litres)
    .bind(c.price)
    .bind(c.value)
    .bind(c.price_source)
    .execute(&pool)
    .await?;
    fetch_with_stats(&pool, vehicle_id, id).await.map(Json)
}

async fn remove(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let sql = format!("DELETE FROM fuel_logs WHERE id = $1 AND {}", owned_by(2));
    let result = sqlx::query(&sql)
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("fuel entry"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::str::FromStr;

    fn d(s: &str) -> Decimal {
        Decimal::from_str(s).unwrap()
    }

    #[test]
    fn value_from_litres_and_price() {
        let (l, p, v) = work_out_amounts(Some(d("10")), Some(d("371.50")), None).unwrap();
        assert_eq!((l, p, v), (d("10"), d("371.50"), d("3715.00")));
    }

    #[test]
    fn litres_from_price_and_value() {
        let (l, _, _) = work_out_amounts(None, Some(d("371")), Some(d("5000"))).unwrap();
        assert_eq!(l, d("13.477"));
    }

    #[test]
    fn price_from_litres_and_value() {
        let (_, p, _) = work_out_amounts(Some(d("8")), None, Some(d("3000"))).unwrap();
        assert_eq!(p, d("375.00"));
    }

    #[test]
    fn needs_two_values() {
        assert!(work_out_amounts(None, None, Some(d("5000"))).is_err());
        assert!(work_out_amounts(Some(d("0")), Some(d("371")), None).is_err());
    }
}
