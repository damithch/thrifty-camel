//! Super admin area. For now one route with counts across the whole system;
//! more admin tools can be added here later.

use axum::{extract::State, routing::get, Json, Router};
use sqlx::PgPool;

use crate::auth::{require_super_admin, AuthUser};
use crate::error::AppResult;
use crate::models::AdminStats;
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/api/admin/stats", get(stats))
}

async fn stats(State(pool): State<PgPool>, user: AuthUser) -> AppResult<Json<AdminStats>> {
    require_super_admin(&pool, &user).await?;
    let stats = sqlx::query_as::<_, AdminStats>(
        "SELECT (SELECT COUNT(*) FROM users)     AS users,
                (SELECT COUNT(*) FROM vehicles)  AS vehicles,
                (SELECT COUNT(*) FROM fuel_logs) AS fuel_logs,
                (SELECT COUNT(*) FROM trips)     AS trips,
                (SELECT COUNT(*) FROM services)  AS services",
    )
    .fetch_one(&pool)
    .await?;
    Ok(Json(stats))
}
