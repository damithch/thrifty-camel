//! Sign up, log in, and "who am I".

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};

use crate::auth::{hash_password, make_token, verify_password, AuthUser};
use crate::error::{AppError, AppResult};
use crate::models::{AuthReply, LoginInput, SignupInput, User};
use crate::state::AppState;

const COLUMNS: &str = "id, email, name, role, created_at";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/auth/signup", post(signup))
        .route("/api/auth/login", post(login))
        .route("/api/auth/me", get(me))
}

/// New accounts are always plain users; a super admin is set in the database.
async fn signup(
    State(state): State<AppState>,
    Json(input): Json<SignupInput>,
) -> AppResult<(StatusCode, Json<AuthReply>)> {
    let input = input.cleaned()?;
    let password_hash = hash_password(input.password).await?;
    let sql = format!(
        "INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING {COLUMNS}"
    );
    let user = sqlx::query_as::<_, User>(&sql)
        .bind(&input.email)
        .bind(password_hash)
        .bind(&input.name)
        .fetch_one(&state.pool)
        .await
        .map_err(|e| match AppError::from(e) {
            AppError::Conflict(_) => {
                AppError::Conflict("an account with this email already exists".into())
            }
            other => other,
        })?;
    let token = make_token(&state.keys, user.id, &user.role)?;
    Ok((StatusCode::CREATED, Json(AuthReply { token, user })))
}

async fn login(
    State(state): State<AppState>,
    Json(input): Json<LoginInput>,
) -> AppResult<Json<AuthReply>> {
    let email = input.email.trim().to_lowercase();
    let found: Option<(String,)> =
        sqlx::query_as("SELECT password_hash FROM users WHERE email = $1")
            .bind(&email)
            .fetch_optional(&state.pool)
            .await?;
    // Same message for an unknown email and a wrong password, so nobody can
    // find out which emails have accounts.
    let wrong = || AppError::Unauthorized("wrong email or password");
    let (stored_hash,) = found.ok_or_else(wrong)?;
    if !verify_password(input.password, stored_hash).await? {
        return Err(wrong());
    }
    let sql = format!("SELECT {COLUMNS} FROM users WHERE email = $1");
    let user = sqlx::query_as::<_, User>(&sql)
        .bind(&email)
        .fetch_one(&state.pool)
        .await?;
    let token = make_token(&state.keys, user.id, &user.role)?;
    Ok(Json(AuthReply { token, user }))
}

async fn me(State(state): State<AppState>, user: AuthUser) -> AppResult<Json<User>> {
    let sql = format!("SELECT {COLUMNS} FROM users WHERE id = $1");
    sqlx::query_as::<_, User>(&sql)
        .bind(user.id)
        .fetch_optional(&state.pool)
        .await?
        .map(Json)
        .ok_or(AppError::Unauthorized("this account no longer exists"))
}
