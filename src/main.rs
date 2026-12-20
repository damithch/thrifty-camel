//! thrifty-camel: vehicle expense tracker API: starts the web server.

mod auth;
mod db;
mod error;
mod models;
mod price_sync;
mod routes;
mod state;

use state::{AppState, Keys};
use std::{net::SocketAddr, sync::Arc};
use tower_http::cors::CorsLayer;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Load DATABASE_URL, JWT_SECRET (and optional PORT) from .env if it exists.
    dotenvy::dotenv().ok();
    let database_url = std::env::var("DATABASE_URL")
        .map_err(|_| "DATABASE_URL is not set. Put your Neon connection string in .env")?;

    let jwt_secret = std::env::var("JWT_SECRET")
        .map_err(|_| "JWT_SECRET is not set. Put a long random string in .env")?;
    if jwt_secret.len() < 32 {
        return Err("JWT_SECRET must be at least 32 characters long".into());
    }

    let pool = db::connect(&database_url).await?;
    db::run_migrations(&pool).await?;
    println!("Connected to the database and applied migrations");

    // Permissive CORS so a front end on another address can call the API.
    // Tighten this to your front end's address before going live.
    // Daily fuel price update from Ceylon Petroleum's site (off unless CPC_PRICE_SYNC=true).
    price_sync::start_if_enabled(pool.clone());

    let state = AppState {
        pool,
        keys: Arc::new(Keys::from_secret(&jwt_secret)),
    };
    let app = routes::router(state).layer(CorsLayer::permissive());

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(3000);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("thrifty-camel API listening on http://localhost:{port}");

    axum::serve(listener, app).await?;
    Ok(())
}
