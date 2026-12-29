//! Puts every group of routes together into one router.

mod admin;
mod auth;
mod fuel;
pub mod fuel_prices;
mod reports;
mod running_cost;
mod services;
mod trips;
mod vehicles;

use axum::{extract::State, routing::get, Json, Router};
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::error::AppResult;
use crate::state::AppState;

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .merge(auth::routes())
        .merge(admin::routes())
        .merge(vehicles::routes())
        .merge(fuel::routes())
        .merge(fuel_prices::routes())
        .merge(trips::routes())
        .merge(services::routes())
        .merge(reports::routes())
        .merge(running_cost::routes())
        .with_state(state)
}

/// Quick check that the server is up and can reach the database. No log-in needed.
async fn health(State(pool): State<PgPool>) -> AppResult<Json<Value>> {
    sqlx::query("SELECT 1").execute(&pool).await?;
    Ok(Json(json!({ "status": "ok" })))
}
