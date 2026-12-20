//! Super admin area. For now one route with counts across the whole system;
//! more admin tools can be added here later.

use axum::{extract::State, routing::get, Json, Router};
use sqlx::PgPool;

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::AdminStats;
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/api/admin/stats", get(stats))
}

async fn stats(State(pool): State<PgPool>, user: AuthUser) -> AppResult<Json<AdminStats>> {
    // Check the role in the database too, in case it changed since the token was made.
    let role: Option<String> = sqlx::query_scalar("SELECT role FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_optional(&pool)
        .await?;
    if !user.is_super_admin() || role.as_deref() != Some("super_admin") {
        return Err(AppError::Forbidden("super admins only"));
    }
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
