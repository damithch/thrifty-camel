//! Date-range totals: litres, fuel cost, km driven, service cost,
//! for one vehicle or for all vehicles together.

use axum::{
    extract::{Path, Query, State},
    routing::get,
    Json, Router,
};
use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use super::vehicles::{ensure_vehicle, owned_by};
use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{DateRange, Report, ReportTotals};
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/reports", get(all_vehicles))
        .route("/api/vehicles/{id}/reports", get(one_vehicle))
}

async fn all_vehicles(
    State(pool): State<PgPool>,
    user: AuthUser,
    Query(range): Query<DateRange>,
) -> AppResult<Json<Report>> {
    build_report(&pool, &user, None, range).await.map(Json)
}

async fn one_vehicle(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(range): Query<DateRange>,
) -> AppResult<Json<Report>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    build_report(&pool, &user, Some(vehicle_id), range)
        .await
        .map(Json)
}

async fn build_report(
    pool: &PgPool,
    user: &AuthUser,
    vehicle_id: Option<Uuid>,
    range: DateRange,
) -> AppResult<Report> {
    if range.from > range.to {
        return Err(AppError::BadRequest("from must be on or before to".into()));
    }

    // $1 = vehicle (or NULL for all the user's vehicles), $2 = from, $3 = to
    // (both days included), $4 = the signed-in user.
    let sql = format!(
        "WITH f AS (SELECT * FROM fuel_logs WHERE ($1::uuid IS NULL OR vehicle_id = $1) AND date BETWEEN $2 AND $3 AND {owned}),
              t AS (SELECT * FROM trips     WHERE ($1::uuid IS NULL OR vehicle_id = $1) AND date BETWEEN $2 AND $3 AND {owned}),
              s AS (SELECT * FROM services  WHERE ($1::uuid IS NULL OR vehicle_id = $1) AND date BETWEEN $2 AND $3 AND {owned})
         SELECT
            (SELECT COALESCE(SUM(litres), 0)   FROM f) AS fuel_litres,
            (SELECT COALESCE(SUM(value_rs), 0) FROM f) AS fuel_cost_rs,
            (SELECT COUNT(*)                   FROM f) AS fill_ups,
            (SELECT COALESCE(SUM(km), 0)::bigint FROM t) AS trip_km,
            (SELECT COUNT(*)                   FROM t) AS trip_count,
            (SELECT COALESCE(SUM(cost_rs), 0)  FROM s) AS service_cost_rs,
            (SELECT COUNT(*)                   FROM s) AS service_count",
        owned = owned_by(4)
    );
    let totals = sqlx::query_as::<_, ReportTotals>(&sql)
        .bind(vehicle_id)
        .bind(range.from)
        .bind(range.to)
        .bind(user.id)
        .fetch_one(pool)
        .await?;

    Ok(summarise(vehicle_id, range, totals))
}

/// Adds the worked-out figures (total cost, km per litre, cost per km).
fn summarise(vehicle_id: Option<Uuid>, range: DateRange, t: ReportTotals) -> Report {
    let total_cost_rs = t.fuel_cost_rs + t.service_cost_rs;
    let km = Decimal::from(t.trip_km);
    let km_per_litre =
        (t.fuel_litres > Decimal::ZERO && t.trip_km > 0).then(|| (km / t.fuel_litres).round_dp(2));
    let cost_per_km_rs = (t.trip_km > 0).then(|| (total_cost_rs / km).round_dp(2));

    Report {
        vehicle_id,
        from: range.from,
        to: range.to,
        fuel_litres: t.fuel_litres,
        fuel_cost_rs: t.fuel_cost_rs,
        fill_ups: t.fill_ups,
        trip_km: t.trip_km,
        trip_count: t.trip_count,
        service_cost_rs: t.service_cost_rs,
        service_count: t.service_count,
        total_cost_rs,
        km_per_litre,
        cost_per_km_rs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    #[test]
    fn works_out_ratios() {
        let range = DateRange {
            from: NaiveDate::from_ymd_opt(2026, 12, 1).unwrap(),
            to: NaiveDate::from_ymd_opt(2026, 12, 31).unwrap(),
        };
        let totals = ReportTotals {
            fuel_litres: Decimal::from(40),
            fuel_cost_rs: Decimal::from(14_000),
            fill_ups: 3,
            trip_km: 500,
            trip_count: 10,
            service_cost_rs: Decimal::from(6_000),
            service_count: 1,
        };
        let r = summarise(None, range, totals);
        assert_eq!(r.total_cost_rs, Decimal::from(20_000));
        assert_eq!(r.km_per_litre, Some(Decimal::new(1250, 2)));
        assert_eq!(r.cost_per_km_rs, Some(Decimal::from(40)));
    }

    #[test]
    fn no_ratios_without_km() {
        let range = DateRange {
            from: NaiveDate::from_ymd_opt(2026, 12, 1).unwrap(),
            to: NaiveDate::from_ymd_opt(2026, 12, 1).unwrap(),
        };
        let totals = ReportTotals {
            fuel_litres: Decimal::ZERO,
            fuel_cost_rs: Decimal::ZERO,
            fill_ups: 0,
            trip_km: 0,
            trip_count: 0,
            service_cost_rs: Decimal::ZERO,
            service_count: 0,
        };
        let r = summarise(None, range, totals);
        assert_eq!((r.km_per_litre, r.cost_per_km_rs), (None, None));
    }
}
