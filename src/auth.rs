//! Accounts: hashing passwords, making and checking log-in tokens,
//! and the AuthUser extractor that every protected route takes.

use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{extract::FromRequestParts, http::request::Parts};
use chrono::Utc;
use jsonwebtoken::{decode, encode, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::{AppState, Keys};

/// How long a log-in token lasts.
const TOKEN_DAYS: i64 = 7;

/// What is stored inside a token.
#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    sub: Uuid,
    role: String,
    exp: i64,
}

/// The signed-in user, taken from the "Authorization: Bearer <token>" header.
/// Adding `user: AuthUser` to a route makes it require log-in.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: Uuid,
    pub role: String,
}

impl AuthUser {
    pub fn is_super_admin(&self) -> bool {
        self.role == "super_admin"
    }
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "))
            .ok_or(AppError::Unauthorized("log in first"))?;
        let claims = decode::<Claims>(token, &state.keys.decoding, &Validation::default())
            .map_err(|_| AppError::Unauthorized("your log-in has expired or is not valid"))?
            .claims;
        Ok(AuthUser {
            id: claims.sub,
            role: claims.role,
        })
    }
}

/// Replies 403 unless the user is a super admin. Checks the database too,
/// in case the role changed since the token was made.
pub async fn require_super_admin(pool: &sqlx::PgPool, user: &AuthUser) -> AppResult<()> {
    let role: Option<String> = sqlx::query_scalar("SELECT role FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_optional(pool)
        .await?;
    if !user.is_super_admin() || role.as_deref() != Some("super_admin") {
        return Err(AppError::Forbidden("super admins only"));
    }
    Ok(())
}

pub fn make_token(keys: &Keys, user_id: Uuid, role: &str) -> AppResult<String> {
    let claims = Claims {
        sub: user_id,
        role: role.to_string(),
        exp: Utc::now().timestamp() + TOKEN_DAYS * 24 * 60 * 60,
    };
    encode(&Header::default(), &claims, &keys.encoding)
        .map_err(|e| AppError::Internal(format!("could not make token: {e}")))
}

/// Hashing is slow on purpose (it makes stolen hashes hard to crack),
/// so it runs on a separate thread to keep the server responsive.
pub async fn hash_password(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|e| AppError::Internal(format!("could not hash password: {e}")))
    })
    .await
    .map_err(|e| AppError::Internal(format!("hashing task failed: {e}")))?
}

pub async fn verify_password(password: String, stored_hash: String) -> AppResult<bool> {
    tokio::task::spawn_blocking(move || {
        let parsed = PasswordHash::new(&stored_hash)
            .map_err(|e| AppError::Internal(format!("bad stored hash: {e}")))?;
        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok())
    })
    .await
    .map_err(|e| AppError::Internal(format!("hashing task failed: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn password_round_trip() {
        let hash = hash_password("camel-pass-123".into()).await.unwrap();
        assert!(verify_password("camel-pass-123".into(), hash.clone())
            .await
            .unwrap());
        assert!(!verify_password("wrong".into(), hash).await.unwrap());
    }

    #[test]
    fn token_round_trip() {
        let keys = Keys::from_secret("test-secret-that-is-long-enough-123456");
        let id = Uuid::new_v4();
        let token = make_token(&keys, id, "user").unwrap();
        let claims = decode::<Claims>(&token, &keys.decoding, &Validation::default())
            .unwrap()
            .claims;
        assert_eq!((claims.sub, claims.role.as_str()), (id, "user"));
    }
}
