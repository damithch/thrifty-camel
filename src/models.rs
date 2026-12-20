//! The shapes of data: rows read from the database (sent out as JSON)
//! and inputs received from the client (checked before saving).

use chrono::{DateTime, NaiveDate, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::error::{AppError, AppResult};

/// Trims a text field and turns an empty one into None.
fn clean(text: Option<String>) -> Option<String> {
    text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty())
}

fn required(text: String, field: &str) -> AppResult<String> {
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err(AppError::BadRequest(format!("{field} is required")));
    }
    Ok(text)
}

// ---------- Accounts ----------

/// A user as sent to the client (never includes the password hash).
#[derive(Debug, Serialize, FromRow)]
pub struct User {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    pub role: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct SignupInput {
    pub email: String,
    pub password: String,
    pub name: String,
}

impl SignupInput {
    pub fn cleaned(self) -> AppResult<Self> {
        let email = self.email.trim().to_lowercase();
        if !email.contains('@') || email.len() < 5 {
            return Err(AppError::BadRequest("enter a valid email".into()));
        }
        if self.password.chars().count() < 8 {
            return Err(AppError::BadRequest(
                "password must be at least 8 characters".into(),
            ));
        }
        Ok(Self {
            email,
            name: required(self.name, "name")?,
            password: self.password,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct LoginInput {
    pub email: String,
    pub password: String,
}

/// Reply to sign-up and log-in: the token to send as "Authorization: Bearer <token>".
#[derive(Debug, Serialize)]
pub struct AuthReply {
    pub token: String,
    pub user: User,
}

/// Counts across the whole system, for the super admin.
#[derive(Debug, Serialize, FromRow)]
pub struct AdminStats {
    pub users: i64,
    pub vehicles: i64,
    pub fuel_logs: i64,
    pub trips: i64,
    pub services: i64,
}

// ---------- Vehicles ----------

#[derive(Debug, Serialize, FromRow)]
pub struct Vehicle {
    pub id: Uuid,
    pub user_id: Uuid,
    pub name: String,
    pub plate: Option<String>,
    pub default_fuel_type: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct VehicleInput {
    pub name: String,
    pub plate: Option<String>,
    pub default_fuel_type: Option<String>,
}

impl VehicleInput {
    pub fn cleaned(self) -> AppResult<Self> {
        Ok(Self {
            name: required(self.name, "name")?,
            plate: clean(self.plate),
            default_fuel_type: clean(self.default_fuel_type).map(|f| f.to_lowercase()),
        })
    }
}

// ---------- Fuel fill-ups ----------

#[derive(Debug, Serialize, FromRow)]
pub struct FuelLog {
    pub id: Uuid,
    pub vehicle_id: Uuid,
    pub date: NaiveDate,
    pub station: Option<String>,
    pub odometer_km: i32,
    pub fuel_type: String,
    pub litres: Decimal,
    pub price_per_l: Decimal,
    pub value_rs: Decimal,
    pub created_at: DateTime<Utc>,
}

/// Send any two of litres, price_per_l and value_rs; the third is worked out.
/// fuel_type falls back to the vehicle's default fuel type.
#[derive(Debug, Deserialize)]
pub struct FuelInput {
    pub date: NaiveDate,
    pub station: Option<String>,
    pub odometer_km: i32,
    pub fuel_type: Option<String>,
    pub litres: Option<Decimal>,
    pub price_per_l: Option<Decimal>,
    pub value_rs: Option<Decimal>,
}

// ---------- Trips ----------

#[derive(Debug, Serialize, FromRow)]
pub struct Trip {
    pub id: Uuid,
    pub vehicle_id: Uuid,
    pub date: NaiveDate,
    pub route: Option<String>,
    pub odometer_start_km: i32,
    pub odometer_end_km: i32,
    pub km: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct TripInput {
    pub date: NaiveDate,
    pub route: Option<String>,
    pub odometer_start_km: i32,
    pub odometer_end_km: i32,
}

impl TripInput {
    pub fn cleaned(self) -> AppResult<Self> {
        if self.odometer_start_km < 0 {
            return Err(AppError::BadRequest(
                "odometer_start_km cannot be negative".into(),
            ));
        }
        if self.odometer_end_km < self.odometer_start_km {
            return Err(AppError::BadRequest(
                "odometer_end_km must be at least odometer_start_km".into(),
            ));
        }
        Ok(Self {
            route: clean(self.route),
            ..self
        })
    }
}

// ---------- Services ----------

#[derive(Debug, Serialize, FromRow)]
pub struct Service {
    pub id: Uuid,
    pub vehicle_id: Uuid,
    pub date: NaiveDate,
    pub odometer_km: i32,
    pub work_done: String,
    pub place: Option<String>,
    pub cost_rs: Decimal,
    pub tags: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct ServiceInput {
    pub date: NaiveDate,
    pub odometer_km: i32,
    pub work_done: String,
    pub place: Option<String>,
    #[serde(default)]
    pub cost_rs: Decimal,
    #[serde(default)]
    pub tags: Vec<String>,
}

impl ServiceInput {
    pub fn cleaned(self) -> AppResult<Self> {
        if self.odometer_km < 0 {
            return Err(AppError::BadRequest(
                "odometer_km cannot be negative".into(),
            ));
        }
        if self.cost_rs < Decimal::ZERO {
            return Err(AppError::BadRequest("cost_rs cannot be negative".into()));
        }
        let mut tags: Vec<String> = self
            .tags
            .into_iter()
            .map(|t| t.trim().to_lowercase())
            .filter(|t| !t.is_empty())
            .collect();
        tags.sort();
        tags.dedup();
        Ok(Self {
            work_done: required(self.work_done, "work_done")?,
            place: clean(self.place),
            tags,
            ..self
        })
    }
}

// ---------- Km-based service reminders ----------

#[derive(Debug, Serialize, FromRow)]
pub struct Reminder {
    pub id: Uuid,
    pub vehicle_id: Uuid,
    pub item: String,
    pub interval_km: i32,
    pub enabled: bool,
    pub last_km_override: Option<i32>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct ReminderInput {
    /// Matches a service tag, e.g. "oil".
    pub item: String,
    pub interval_km: i32,
    #[serde(default = "default_true")]
    pub enabled: bool,
    /// Odometer reading of the last time this was done, if it is not logged as a service.
    pub last_km_override: Option<i32>,
}

fn default_true() -> bool {
    true
}

impl ReminderInput {
    pub fn cleaned(self) -> AppResult<Self> {
        if self.interval_km <= 0 {
            return Err(AppError::BadRequest(
                "interval_km must be above zero".into(),
            ));
        }
        if self.last_km_override.is_some_and(|km| km < 0) {
            return Err(AppError::BadRequest(
                "last_km_override cannot be negative".into(),
            ));
        }
        Ok(Self {
            item: required(self.item, "item")?.to_lowercase(),
            ..self
        })
    }
}

/// A reminder plus the km of the last matching service, read in one query.
#[derive(Debug, FromRow)]
pub struct ReminderRow {
    pub id: Uuid,
    pub item: String,
    pub interval_km: i32,
    pub enabled: bool,
    pub last_done_km: Option<i32>,
}

/// Where a reminder stands against the vehicle's latest odometer reading.
#[derive(Debug, Serialize, PartialEq)]
pub struct ReminderStatus {
    pub id: Uuid,
    pub item: String,
    pub interval_km: i32,
    pub enabled: bool,
    pub last_done_km: Option<i32>,
    pub next_due_km: Option<i32>,
    pub current_km: Option<i32>,
    pub km_left: Option<i32>,
    /// "ok", "due_soon", "overdue", "unknown" (never done) or "off" (disabled)
    pub status: &'static str,
}

// ---------- Filters and reports ----------

/// Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD for lists.
#[derive(Debug, Deserialize)]
pub struct DateFilter {
    pub from: Option<NaiveDate>,
    pub to: Option<NaiveDate>,
}

/// Required ?from=YYYY-MM-DD&to=YYYY-MM-DD for reports.
#[derive(Debug, Deserialize)]
pub struct DateRange {
    pub from: NaiveDate,
    pub to: NaiveDate,
}

/// Raw sums straight from the database.
#[derive(Debug, FromRow)]
pub struct ReportTotals {
    pub fuel_litres: Decimal,
    pub fuel_cost_rs: Decimal,
    pub fill_ups: i64,
    pub trip_km: i64,
    pub trip_count: i64,
    pub service_cost_rs: Decimal,
    pub service_count: i64,
}

#[derive(Debug, Serialize)]
pub struct Report {
    pub vehicle_id: Option<Uuid>,
    pub from: NaiveDate,
    pub to: NaiveDate,
    pub fuel_litres: Decimal,
    pub fuel_cost_rs: Decimal,
    pub fill_ups: i64,
    pub trip_km: i64,
    pub trip_count: i64,
    pub service_cost_rs: Decimal,
    pub service_count: i64,
    pub total_cost_rs: Decimal,
    pub km_per_litre: Option<Decimal>,
    pub cost_per_km_rs: Option<Decimal>,
}
