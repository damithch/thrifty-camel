//! Add, list, change and delete the signed-in user's vehicles.

use axum::{
    extract::{Path, State},
    http::StatusCode,
    routing::get,
    Json, Router,
};
use sqlx::PgPool;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::{Vehicle, VehicleInput};
use crate::state::AppState;

const COLUMNS: &str = "id, user_id, name, plate, default_fuel_type, created_at";

/// SQL that keeps a row only if its vehicle belongs to user $N.
/// Used by the fuel, trip, service and reminder routes.
pub fn owned_by(param: u8) -> String {
    format!("vehicle_id IN (SELECT id FROM vehicles WHERE user_id = ${param})")
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/vehicles", get(list).post(create))
        .route(
            "/api/vehicles/{id}",
            get(get_one).put(update).delete(remove),
        )
}

/// Used by the other route files: replies 404 unless the vehicle exists
/// and belongs to the signed-in user.
pub async fn ensure_vehicle(pool: &PgPool, id: Uuid, user: &AuthUser) -> AppResult<()> {
    let found: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM vehicles WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(user.id)
            .fetch_optional(pool)
            .await?;
    found.map(|_| ()).ok_or(AppError::NotFound("vehicle"))
}

async fn list(State(pool): State<PgPool>, user: AuthUser) -> AppResult<Json<Vec<Vehicle>>> {
    let sql = format!("SELECT {COLUMNS} FROM vehicles WHERE user_id = $1 ORDER BY created_at");
    let vehicles = sqlx::query_as::<_, Vehicle>(&sql)
        .bind(user.id)
        .fetch_all(&pool)
        .await?;
    Ok(Json(vehicles))
}

async fn create(
    State(pool): State<PgPool>,
    user: AuthUser,
    Json(input): Json<VehicleInput>,
) -> AppResult<(StatusCode, Json<Vehicle>)> {
    let input = input.cleaned()?;
    let sql = format!(
        "INSERT INTO vehicles (user_id, name, plate, default_fuel_type)
         VALUES ($1, $2, $3, COALESCE($4, 'petrol_92'))
         RETURNING {COLUMNS}"
    );
    let vehicle = sqlx::query_as::<_, Vehicle>(&sql)
        .bind(user.id)
        .bind(&input.name)
        .bind(&input.plate)
        .bind(&input.default_fuel_type)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(vehicle)))
}

async fn get_one(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Vehicle>> {
    let sql = format!("SELECT {COLUMNS} FROM vehicles WHERE id = $1 AND user_id = $2");
    sqlx::query_as::<_, Vehicle>(&sql)
        .bind(id)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("vehicle"))
}

async fn update(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<VehicleInput>,
) -> AppResult<Json<Vehicle>> {
    let input = input.cleaned()?;
    let sql = format!(
        "UPDATE vehicles
         SET name = $3, plate = $4, default_fuel_type = COALESCE($5, default_fuel_type)
         WHERE id = $1 AND user_id = $2
         RETURNING {COLUMNS}"
    );
    sqlx::query_as::<_, Vehicle>(&sql)
        .bind(id)
        .bind(user.id)
        .bind(&input.name)
        .bind(&input.plate)
        .bind(&input.default_fuel_type)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("vehicle"))
}

/// Deleting a vehicle also deletes its fuel, trips, services and reminders.
async fn remove(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let result = sqlx::query("DELETE FROM vehicles WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("vehicle"));
    }
    Ok(StatusCode::NO_CONTENT)
}
