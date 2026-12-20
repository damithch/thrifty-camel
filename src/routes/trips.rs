//! Trips for a vehicle. Each trip has start and end odometer readings;
//! the database works out the km.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, put},
    Json, Router,
};
use sqlx::PgPool;
use uuid::Uuid;

use super::vehicles::{ensure_vehicle, owned_by};
use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{DateFilter, Trip, TripInput};
use crate::state::AppState;

const COLUMNS: &str =
    "id, vehicle_id, date, route, odometer_start_km, odometer_end_km, km, created_at";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/vehicles/{id}/trips", get(list).post(create))
        .route("/api/trips/{id}", put(update).delete(remove))
}

async fn list(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(filter): Query<DateFilter>,
) -> AppResult<Json<Vec<Trip>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let sql = format!(
        "SELECT {COLUMNS} FROM trips
         WHERE vehicle_id = $1
           AND ($2::date IS NULL OR date >= $2)
           AND ($3::date IS NULL OR date <= $3)
         ORDER BY date DESC, odometer_end_km DESC"
    );
    let rows = sqlx::query_as::<_, Trip>(&sql)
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
    Json(input): Json<TripInput>,
) -> AppResult<(StatusCode, Json<Trip>)> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let input = input.cleaned()?;
    let sql = format!(
        "INSERT INTO trips (vehicle_id, date, route, odometer_start_km, odometer_end_km)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING {COLUMNS}"
    );
    let row = sqlx::query_as::<_, Trip>(&sql)
        .bind(vehicle_id)
        .bind(input.date)
        .bind(&input.route)
        .bind(input.odometer_start_km)
        .bind(input.odometer_end_km)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<TripInput>,
) -> AppResult<Json<Trip>> {
    let input = input.cleaned()?;
    let sql = format!(
        "UPDATE trips
         SET date = $2, route = $3, odometer_start_km = $4, odometer_end_km = $5
         WHERE id = $1 AND {owned}
         RETURNING {COLUMNS}",
        owned = owned_by(6)
    );
    sqlx::query_as::<_, Trip>(&sql)
        .bind(id)
        .bind(input.date)
        .bind(&input.route)
        .bind(input.odometer_start_km)
        .bind(input.odometer_end_km)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("trip"))
}

async fn remove(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let sql = format!("DELETE FROM trips WHERE id = $1 AND {}", owned_by(2));
    let result = sqlx::query(&sql)
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("trip"));
    }
    Ok(StatusCode::NO_CONTENT)
}
