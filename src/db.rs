//! Database connection pool and migrations.

use sqlx::postgres::{PgPool, PgPoolOptions};
use std::time::Duration;

/// Opens a small pool of connections to Postgres (Neon).
/// The longer timeout gives Neon time to wake up after it has scaled to zero.
pub async fn connect(database_url: &str) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(15))
        .connect(database_url)
        .await
}

/// Applies any SQL files in ./migrations that have not run yet.
/// The files are built into the program, so nothing extra ships with it.
pub async fn run_migrations(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    sqlx::migrate!("./migrations").run(pool).await
}
