//! Fuel fill-ups for a vehicle. Works out litres, price or value from the other two.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, put},
    Json, Router,
};
use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use super::vehicles::{ensure_vehicle, owned_by};
use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{DateFilter, FuelInput, FuelLog};
use crate::state::AppState;

const COLUMNS: &str =
    "id, vehicle_id, date, station, odometer_km, fuel_type, litres, price_per_l, value_rs, created_at";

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
            "send at least two of litres, price_per_l and value_rs, each above zero".into(),
        )),
    }
}

/// A fill-up after checking, with all three amounts filled in.
struct CheckedFuel {
    litres: Decimal,
    price: Decimal,
    value: Decimal,
    station: Option<String>,
    fuel_type: Option<String>,
}

fn check(input: &FuelInput) -> AppResult<CheckedFuel> {
    if input.odometer_km < 0 {
        return Err(AppError::BadRequest(
            "odometer_km cannot be negative".into(),
        ));
    }
    if input.value_rs.is_some_and(|v| v < Decimal::ZERO) {
        return Err(AppError::BadRequest("value_rs cannot be negative".into()));
    }
    let (litres, price, value) = work_out_amounts(input.litres, input.price_per_l, input.value_rs)?;
    let station = input
        .station
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    let fuel_type = input
        .fuel_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase);
    Ok(CheckedFuel {
        litres,
        price,
        value,
        station,
        fuel_type,
    })
}

async fn list(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(filter): Query<DateFilter>,
) -> AppResult<Json<Vec<FuelLog>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let sql = format!(
        "SELECT {COLUMNS} FROM fuel_logs
         WHERE vehicle_id = $1
           AND ($2::date IS NULL OR date >= $2)
           AND ($3::date IS NULL OR date <= $3)
         ORDER BY date DESC, odometer_km DESC"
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
    let CheckedFuel {
        litres,
        price,
        value,
        station,
        fuel_type,
    } = check(&input)?;
    // Fuel type falls back to the vehicle's default when not sent.
    let sql = format!(
        "INSERT INTO fuel_logs
            (vehicle_id, date, station, odometer_km, fuel_type, litres, price_per_l, value_rs)
         VALUES ($1, $2, $3, $4,
                 COALESCE($5, (SELECT default_fuel_type FROM vehicles WHERE id = $1)),
                 $6, $7, $8)
         RETURNING {COLUMNS}"
    );
    let row = sqlx::query_as::<_, FuelLog>(&sql)
        .bind(vehicle_id)
        .bind(input.date)
        .bind(station)
        .bind(input.odometer_km)
        .bind(fuel_type)
        .bind(litres)
        .bind(price)
        .bind(value)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<FuelInput>,
) -> AppResult<Json<FuelLog>> {
    let CheckedFuel {
        litres,
        price,
        value,
        station,
        fuel_type,
    } = check(&input)?;
    let sql = format!(
        "UPDATE fuel_logs
         SET date = $2, station = $3, odometer_km = $4,
             fuel_type = COALESCE($5, fuel_type),
             litres = $6, price_per_l = $7, value_rs = $8
         WHERE id = $1 AND {owned}
         RETURNING {COLUMNS}",
        owned = owned_by(9)
    );
    sqlx::query_as::<_, FuelLog>(&sql)
        .bind(id)
        .bind(input.date)
        .bind(station)
        .bind(input.odometer_km)
        .bind(fuel_type)
        .bind(litres)
        .bind(price)
        .bind(value)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("fuel entry"))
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
