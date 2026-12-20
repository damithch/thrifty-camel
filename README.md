# thrifty-camel

The backend for the vehicle expense tracker, written in Rust with Axum and Postgres (Neon).
It is multi-user: people sign up and log in, and each user only ever sees their own vehicles
and logs. It logs fuel fill-ups, trips and services by km, keeps km-based service reminders,
and gives totals for any date range. A super admin role is in place for an admin area.
Google sign-in and notebook photo scanning come later.

## Run it

1. Install Rust: https://rustup.rs
2. Copy `.env.example` to `.env` (if `.env` isn't there already) and fill in:
   - `DATABASE_URL`: your Neon connection string (Neon dashboard > Connect). Keep `?sslmode=require`.
   - `JWT_SECRET`: a long random string, at least 32 characters (`openssl rand -hex 32` makes one).
     Changing it logs everyone out.
3. Start it:

   ```
   cargo run
   ```

   On start it connects to the database and creates the tables (the SQL in `migrations/`
   runs once; later starts skip it). It listens on http://localhost:3000. Set `PORT` in `.env`
   to use another port.

4. Check it: open http://localhost:3000/health and you should see `{"status":"ok"}`.

Run the unit tests (no database needed) with `cargo test`.

## Accounts and log-in

1. `POST /api/auth/signup` with `{"email": "...", "password": "...", "name": "..."}`
   (password at least 8 characters), or `POST /api/auth/login` with `{"email", "password"}`.
2. Both reply with `{"token": "...", "user": {...}}`.
3. Send the token on every other request as a header:
   `Authorization: Bearer <token>`. Tokens last 7 days; then the user logs in again.

Passwords are stored only as Argon2 hashes. Every vehicle belongs to the user who made it,
and fuel, trips, services, reminders and reports are all checked against that, so one user
asking for another user's data just gets "not found".

To make yourself super admin, sign up normally, then run this once in Neon's SQL editor and
log in again:

```sql
UPDATE users SET role = 'super_admin' WHERE email = 'you@example.com';
```

## API

All bodies are JSON. Dates are `YYYY-MM-DD`. Money and litres come back as strings
(for example `"5000.00"`) so no cents are lost; you can send them as numbers or strings.

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Server and database check (no log-in) |
| POST | `/api/auth/signup` | Make an account, get a token (no log-in) |
| POST | `/api/auth/login` | Log in, get a token (no log-in) |
| GET | `/api/auth/me` | The signed-in user |
| GET | `/api/admin/stats` | Counts of users, vehicles and logs (super admin only) |
| GET, POST | `/api/vehicles` | List vehicles, add a vehicle |
| GET, PUT, DELETE | `/api/vehicles/{id}` | One vehicle (delete also removes its logs) |
| GET, POST | `/api/vehicles/{id}/fuel` | List fill-ups (`?from=&to=` optional), add one |
| PUT, DELETE | `/api/fuel/{id}` | Change or delete a fill-up |
| GET, POST | `/api/vehicles/{id}/trips` | List trips (`?from=&to=` optional), add one |
| PUT, DELETE | `/api/trips/{id}` | Change or delete a trip |
| GET, POST | `/api/vehicles/{id}/services` | List services (`?from=&to=` optional), add one |
| PUT, DELETE | `/api/services/{id}` | Change or delete a service |
| GET, POST | `/api/vehicles/{id}/reminders` | List km reminders, add one |
| GET | `/api/vehicles/{id}/reminders/status` | Last done, next due, km left, status for each reminder |
| PUT, DELETE | `/api/reminders/{id}` | Change or delete a reminder |
| GET | `/api/vehicles/{id}/reports?from=&to=` | Totals for one vehicle |
| GET | `/api/reports?from=&to=` | Totals for all of the user's vehicles |

Everything except `/health`, sign-up and log-in needs the `Authorization` header.

### Example bodies

Vehicle:
```json
{ "name": "Axio", "plate": "CAB-1234", "default_fuel_type": "petrol" }
```

Fuel fill-up. Send any two of `litres`, `price_per_l`, `value_rs`; the third is worked out.
`fuel_type` falls back to the vehicle's default.
```json
{ "date": "2026-12-02", "odometer_km": 41000, "price_per_l": 371, "value_rs": 5000, "station": "Malabe" }
```

Trip (km is worked out as end minus start):
```json
{ "date": "2026-12-03", "route": "Home - Malabe", "odometer_start_km": 41000, "odometer_end_km": 41120 }
```

Service. `tags` link it to reminders (oil, align, air, fuelf, tune, brake, tyre, other):
```json
{ "date": "2026-11-20", "odometer_km": 36500, "work_done": "Oil change", "place": "Auto Mart", "cost_rs": 8500, "tags": ["oil"] }
```

Reminder. `item` matches a service tag. `last_km_override` is optional, for when the last time
isn't logged as a service:
```json
{ "item": "oil", "interval_km": 5000, "enabled": true, "last_km_override": 36500 }
```

Reminder status is `ok`, `due_soon` (500 km or less left), `overdue`, `unknown`
(never done) or `off` (disabled). "Current km" is the highest odometer reading in any log.

Report fields: `fuel_litres`, `fuel_cost_rs`, `fill_ups`, `trip_km`, `trip_count`,
`service_cost_rs`, `service_count`, `total_cost_rs`, `km_per_litre`, `cost_per_km_rs`.
Both dates are included.

## Files

```
Cargo.toml              packages the project uses
.env.example            the settings to copy into .env (never commit .env)
migrations/0001_init.sql   the tables
src/main.rs             starts the server
src/state.rs            what every route can reach (database, token keys)
src/auth.rs             password hashing, tokens, the "must be logged in" check
src/db.rs               database connection and migrations
src/models.rs           data shapes and input checks
src/error.rs            turns errors into JSON replies
src/routes/mod.rs       joins all routes together
src/routes/auth.rs      sign up, log in, me
src/routes/admin.rs     super admin stats
src/routes/vehicles.rs  vehicles
src/routes/fuel.rs      fuel fill-ups
src/routes/trips.rs     trips
src/routes/services.rs  services and km reminders
src/routes/reports.rs   date-range totals
```

## Pushing to GitHub yourself

The code lives on the `rust-rewrite` branch of https://github.com/damithch/thrifty-camel, so
`main` (the plan) stays as it was. To work on it:

```
git clone https://github.com/damithch/thrifty-camel.git
cd thrifty-camel
git checkout rust-rewrite
```

If you ever need to push this folder to a fresh branch by hand:

```
git clone https://github.com/damithch/thrifty-camel.git
cd thrifty-camel
git checkout -b rust-rewrite
git mv README.md PLAN.md          # keeps the old plan
# copy this project's files in (not the target folder)
git add .
git commit -m "Rust backend"
git push -u origin rust-rewrite
```

`.gitignore` keeps `.env` and `target/` out of Git.

## Before going live

- CORS is open to any site so testing is easy. Limit it to your front end's address in `src/main.rs`.
- Serve it over HTTPS only (most hosts do this for you), since tokens and passwords travel in requests.
- There is no rate limit on log-in yet; add one before many clients use it.
