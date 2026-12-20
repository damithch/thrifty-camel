//! Fuel prices by date. Everyone signed in can read them; only a super admin
//! can add, change or delete a revision. Fill-ups use these to work out litres.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, put},
    Json, Router,
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use crate::auth::{require_super_admin, AuthUser};
use crate::error::{AppError, AppResult};
use crate::models::{
    CurrentPrice, CurrentPrices, FuelPriceInput, FuelPriceRevision, OnDate, FUEL_TYPES,
};
use crate::price_sync::today_in_sri_lanka;
use crate::state::AppState;

const COLUMNS: &str =
    "id, effective_from, petrol_92, petrol_95, auto_diesel, super_diesel, source, created_at";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/fuel-prices", get(list).post(create))
        .route("/api/fuel-prices/current", get(current))
        .route("/api/fuel-prices/{id}", put(update).delete(remove))
}

/// The price of one fuel on a day: from the latest revision on or before that day
/// that has a price for that fuel. Returns the price and the date it started.
/// fuel_type must already be one of the four stored names.
pub async fn price_on(
    pool: &PgPool,
    fuel_type: &str,
    date: NaiveDate,
) -> AppResult<Option<(Decimal, NaiveDate)>> {
    // The column name comes from a fixed list, never from the user's text.
    let column = FUEL_TYPES
        .iter()
        .map(|(name, _)| *name)
        .find(|name| *name == fuel_type)
        .ok_or_else(|| AppError::BadRequest("unknown fuel type".into()))?;
    let sql = format!(
        "SELECT {column}, effective_from FROM fuel_price_revisions
         WHERE {column} IS NOT NULL AND effective_from <= $1
         ORDER BY effective_from DESC LIMIT 1"
    );
    let row: Option<(Decimal, NaiveDate)> =
        sqlx::query_as(&sql).bind(date).fetch_optional(pool).await?;
    Ok(row)
}

/// All four prices on a day.
pub async fn prices_on(pool: &PgPool, date: NaiveDate) -> AppResult<CurrentPrices> {
    let mut prices = Vec::with_capacity(FUEL_TYPES.len());
    for (fuel_type, label) in FUEL_TYPES {
        let found = price_on(pool, fuel_type, date).await?;
        prices.push(CurrentPrice {
            fuel_type,
            label,
            price_rs: found.map(|(p, _)| p),
            since: found.map(|(_, d)| d),
        });
    }
    Ok(CurrentPrices { date, prices })
}

async fn list(
    State(pool): State<PgPool>,
    _user: AuthUser,
) -> AppResult<Json<Vec<FuelPriceRevision>>> {
    let sql = format!("SELECT {COLUMNS} FROM fuel_price_revisions ORDER BY effective_from DESC");
    let rows = sqlx::query_as::<_, FuelPriceRevision>(&sql)
        .fetch_all(&pool)
        .await?;
    Ok(Json(rows))
}

/// Prices today (Sri Lanka time), or on ?date=YYYY-MM-DD.
async fn current(
    State(pool): State<PgPool>,
    _user: AuthUser,
    Query(on): Query<OnDate>,
) -> AppResult<Json<CurrentPrices>> {
    let date = on.date.unwrap_or_else(today_in_sri_lanka);
    prices_on(&pool, date).await.map(Json)
}

async fn create(
    State(pool): State<PgPool>,
    user: AuthUser,
    Json(input): Json<FuelPriceInput>,
) -> AppResult<(StatusCode, Json<FuelPriceRevision>)> {
    require_super_admin(&pool, &user).await?;
    input.check()?;
    let sql = format!(
        "INSERT INTO fuel_price_revisions
            (effective_from, petrol_92, petrol_95, auto_diesel, super_diesel, source)
         VALUES ($1, $2, $3, $4, $5, 'manual')
         RETURNING {COLUMNS}"
    );
    let row = sqlx::query_as::<_, FuelPriceRevision>(&sql)
        .bind(input.effective_from)
        .bind(input.petrol_92)
        .bind(input.petrol_95)
        .bind(input.auto_diesel)
        .bind(input.super_diesel)
        .fetch_one(&pool)
        .await
        .map_err(|e| match AppError::from(e) {
            AppError::Conflict(_) => {
                AppError::Conflict("there is already a price revision for that date".into())
            }
            other => other,
        })?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<FuelPriceInput>,
) -> AppResult<Json<FuelPriceRevision>> {
    require_super_admin(&pool, &user).await?;
    input.check()?;
    let sql = format!(
        "UPDATE fuel_price_revisions
         SET effective_from = $2, petrol_92 = $3, petrol_95 = $4,
             auto_diesel = $5, super_diesel = $6, source = 'manual'
         WHERE id = $1
         RETURNING {COLUMNS}"
    );
    sqlx::query_as::<_, FuelPriceRevision>(&sql)
        .bind(id)
        .bind(input.effective_from)
        .bind(input.petrol_92)
        .bind(input.petrol_95)
        .bind(input.auto_diesel)
        .bind(input.super_diesel)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("price revision"))
}

/// Deleting a revision doesn't change fill-ups already saved; they keep their own price.
async fn remove(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    require_super_admin(&pool, &user).await?;
    let result = sqlx::query("DELETE FROM fuel_price_revisions WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("price revision"));
    }
    Ok(StatusCode::NO_CONTENT)
}
