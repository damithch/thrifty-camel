//! Service records for a vehicle, plus km-based reminders
//! (e.g. "oil every 5000 km") and where each reminder stands now.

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
use crate::models::{
    DateFilter, Reminder, ReminderInput, ReminderRow, ReminderStatus, Service, ServiceInput,
};
use crate::state::AppState;

const SERVICE_COLUMNS: &str =
    "id, vehicle_id, date, odometer_km, work_done, place, cost_rs, tags, created_at";
const REMINDER_COLUMNS: &str =
    "id, vehicle_id, item, interval_km, enabled, last_km_override, created_at";

/// A reminder counts as "due soon" within this many km of its due point.
const DUE_SOON_KM: i32 = 500;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/vehicles/{id}/services",
            get(list_services).post(create_service),
        )
        .route(
            "/api/services/{id}",
            put(update_service).delete(remove_service),
        )
        .route(
            "/api/vehicles/{id}/reminders",
            get(list_reminders).post(create_reminder),
        )
        .route(
            "/api/vehicles/{id}/reminders/status",
            get(reminder_statuses),
        )
        .route(
            "/api/reminders/{id}",
            put(update_reminder).delete(remove_reminder),
        )
}

// ---------- Service records ----------

async fn list_services(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Query(filter): Query<DateFilter>,
) -> AppResult<Json<Vec<Service>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let sql = format!(
        "SELECT {SERVICE_COLUMNS} FROM services
         WHERE vehicle_id = $1
           AND ($2::date IS NULL OR date >= $2)
           AND ($3::date IS NULL OR date <= $3)
         ORDER BY date DESC, odometer_km DESC"
    );
    let rows = sqlx::query_as::<_, Service>(&sql)
        .bind(vehicle_id)
        .bind(filter.from)
        .bind(filter.to)
        .fetch_all(&pool)
        .await?;
    Ok(Json(rows))
}

async fn create_service(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Json(input): Json<ServiceInput>,
) -> AppResult<(StatusCode, Json<Service>)> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let input = input.cleaned()?;
    let sql = format!(
        "INSERT INTO services (vehicle_id, date, odometer_km, work_done, place, cost_rs, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING {SERVICE_COLUMNS}"
    );
    let row = sqlx::query_as::<_, Service>(&sql)
        .bind(vehicle_id)
        .bind(input.date)
        .bind(input.odometer_km)
        .bind(&input.work_done)
        .bind(&input.place)
        .bind(input.cost_rs)
        .bind(&input.tags)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update_service(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<ServiceInput>,
) -> AppResult<Json<Service>> {
    let input = input.cleaned()?;
    let sql = format!(
        "UPDATE services
         SET date = $2, odometer_km = $3, work_done = $4, place = $5, cost_rs = $6, tags = $7
         WHERE id = $1 AND {owned}
         RETURNING {SERVICE_COLUMNS}",
        owned = owned_by(8)
    );
    sqlx::query_as::<_, Service>(&sql)
        .bind(id)
        .bind(input.date)
        .bind(input.odometer_km)
        .bind(&input.work_done)
        .bind(&input.place)
        .bind(input.cost_rs)
        .bind(&input.tags)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("service"))
}

async fn remove_service(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let sql = format!("DELETE FROM services WHERE id = $1 AND {}", owned_by(2));
    let result = sqlx::query(&sql)
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("service"));
    }
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Reminders ----------

async fn list_reminders(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
) -> AppResult<Json<Vec<Reminder>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let sql = format!(
        "SELECT {REMINDER_COLUMNS} FROM service_reminders WHERE vehicle_id = $1 ORDER BY item"
    );
    let rows = sqlx::query_as::<_, Reminder>(&sql)
        .bind(vehicle_id)
        .fetch_all(&pool)
        .await?;
    Ok(Json(rows))
}

async fn create_reminder(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
    Json(input): Json<ReminderInput>,
) -> AppResult<(StatusCode, Json<Reminder>)> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;
    let input = input.cleaned()?;
    let sql = format!(
        "INSERT INTO service_reminders (vehicle_id, item, interval_km, enabled, last_km_override)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING {REMINDER_COLUMNS}"
    );
    let row = sqlx::query_as::<_, Reminder>(&sql)
        .bind(vehicle_id)
        .bind(&input.item)
        .bind(input.interval_km)
        .bind(input.enabled)
        .bind(input.last_km_override)
        .fetch_one(&pool)
        .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn update_reminder(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(input): Json<ReminderInput>,
) -> AppResult<Json<Reminder>> {
    let input = input.cleaned()?;
    let sql = format!(
        "UPDATE service_reminders
         SET item = $2, interval_km = $3, enabled = $4, last_km_override = $5
         WHERE id = $1 AND {owned}
         RETURNING {REMINDER_COLUMNS}",
        owned = owned_by(6)
    );
    sqlx::query_as::<_, Reminder>(&sql)
        .bind(id)
        .bind(&input.item)
        .bind(input.interval_km)
        .bind(input.enabled)
        .bind(input.last_km_override)
        .bind(user.id)
        .fetch_optional(&pool)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound("reminder"))
}

async fn remove_reminder(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let sql = format!(
        "DELETE FROM service_reminders WHERE id = $1 AND {}",
        owned_by(2)
    );
    let result = sqlx::query(&sql)
        .bind(id)
        .bind(user.id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("reminder"));
    }
    Ok(StatusCode::NO_CONTENT)
}

/// For each reminder: when it was last done, when it is next due,
/// and how many km are left, against the vehicle's highest odometer reading.
async fn reminder_statuses(
    State(pool): State<PgPool>,
    user: AuthUser,
    Path(vehicle_id): Path<Uuid>,
) -> AppResult<Json<Vec<ReminderStatus>>> {
    ensure_vehicle(&pool, vehicle_id, &user).await?;

    // Latest odometer reading from any log.
    let current_km: Option<i32> = sqlx::query_scalar(
        "SELECT GREATEST(
            (SELECT MAX(odometer_km)     FROM fuel_logs WHERE vehicle_id = $1),
            (SELECT MAX(odometer_end_km) FROM trips     WHERE vehicle_id = $1),
            (SELECT MAX(odometer_km)     FROM services  WHERE vehicle_id = $1))",
    )
    .bind(vehicle_id)
    .fetch_one(&pool)
    .await?;

    // Last time each item was done: the latest service tagged with it,
    // or the manual override, whichever is higher.
    let rows = sqlx::query_as::<_, ReminderRow>(
        "SELECT r.id, r.item, r.interval_km, r.enabled,
                GREATEST(
                    r.last_km_override,
                    (SELECT MAX(s.odometer_km) FROM services s
                     WHERE s.vehicle_id = r.vehicle_id AND r.item = ANY(s.tags))
                ) AS last_done_km
         FROM service_reminders r
         WHERE r.vehicle_id = $1
         ORDER BY r.item",
    )
    .bind(vehicle_id)
    .fetch_all(&pool)
    .await?;

    let statuses = rows
        .into_iter()
        .map(|row| reminder_status(row, current_km))
        .collect();
    Ok(Json(statuses))
}

/// The km arithmetic for one reminder, kept apart so it can be tested without a database.
fn reminder_status(row: ReminderRow, current_km: Option<i32>) -> ReminderStatus {
    let next_due_km = row.last_done_km.map(|last| last + row.interval_km);
    let km_left = match (next_due_km, current_km) {
        (Some(due), Some(now)) => Some(due - now),
        _ => None,
    };
    let status = if !row.enabled {
        "off"
    } else {
        match km_left {
            None => "unknown",
            Some(left) if left <= 0 => "overdue",
            Some(left) if left <= DUE_SOON_KM => "due_soon",
            Some(_) => "ok",
        }
    };
    ReminderStatus {
        id: row.id,
        item: row.item,
        interval_km: row.interval_km,
        enabled: row.enabled,
        last_done_km: row.last_done_km,
        next_due_km,
        current_km,
        km_left,
        status,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(last_done_km: Option<i32>, enabled: bool) -> ReminderRow {
        ReminderRow {
            id: Uuid::nil(),
            item: "oil".into(),
            interval_km: 5000,
            enabled,
            last_done_km,
        }
    }

    #[test]
    fn ok_when_far_from_due() {
        let s = reminder_status(row(Some(40_000), true), Some(41_000));
        assert_eq!(
            (s.next_due_km, s.km_left, s.status),
            (Some(45_000), Some(4_000), "ok")
        );
    }

    #[test]
    fn due_soon_and_overdue() {
        assert_eq!(
            reminder_status(row(Some(40_000), true), Some(44_600)).status,
            "due_soon"
        );
        assert_eq!(
            reminder_status(row(Some(40_000), true), Some(45_200)).status,
            "overdue"
        );
    }

    #[test]
    fn unknown_and_off() {
        assert_eq!(
            reminder_status(row(None, true), Some(10_000)).status,
            "unknown"
        );
        assert_eq!(
            reminder_status(row(Some(1), false), Some(10_000)).status,
            "off"
        );
    }
}
