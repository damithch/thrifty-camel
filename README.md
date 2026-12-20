# thrifty-camel

The backend for the vehicle expense tracker, written in Rust with Axum and Postgres (Neon).
It is multi-user: people sign up and log in, and each user only ever sees their own vehicles
and logs. It keeps fuel prices by date (shared by everyone, kept up to date by a super admin or
a daily update from Ceylon Petroleum's site), logs fuel fill-ups in rupees and works out
the litres, logs trips and services by km, keeps km-based service reminders,
and gives totals for any date range. A super admin role is in place for an admin area.
Google sign-in and notebook photo scanning come later.

The web app (Next.js) is in [`web/`](web/README.md). Start this backend first, then the web app.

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
| GET | `/api/fuel-prices` | All price revisions, newest first |
| GET | `/api/fuel-prices/current` | The four prices today (or `?date=YYYY-MM-DD`) and since when |
| POST | `/api/fuel-prices` | Add a revision (super admin only) |
| PUT, DELETE | `/api/fuel-prices/{id}` | Change or delete a revision (super admin only) |
| GET, POST | `/api/vehicles/{id}/fuel` | List fill-ups with km since last and km/L (`?from=&to=` optional), add one |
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

Fuel types are `petrol_92`, `petrol_95`, `auto_diesel` and `super_diesel`
("Petrol 92", "diesel" and similar are accepted too).

Vehicle:
```json
{ "name": "Axio", "plate": "CAB-1234", "default_fuel_type": "petrol_92" }
```

Fuel price revision (super admin). A fuel left out keeps its earlier price:
```json
{ "effective_from": "2026-12-01", "petrol_92": 299, "petrol_95": 361, "auto_diesel": 283, "super_diesel": 313 }
```

Fuel fill-up. Usually just the rupees paid: the price for that fuel on that date is looked up
in fuel prices by date and the litres are worked out (`price_source` is then `"table"`).
`fuel_type` falls back to the vehicle's default.
```json
{ "date": "2026-12-02", "odometer_km": 41000, "value_rs": 5000, "station": "Malabe" }
```
For a fill at a different price (Lanka IOC, Sinopec), add `"price_per_l": 290`
(`price_source` is then `"manual"`). You can also send `litres` instead of a price.
Each fill-up comes back with `km_since_last` (from the previous fill-up's odometer) and
`km_per_l` (that km divided by this fill-up's litres, which assumes a full tank each time).
Editing an old price revision doesn't change fill-ups already saved.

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

## Daily fuel price update

Set `CPC_PRICE_SYNC=true` in `.env` and the server checks Ceylon Petroleum Corporation's
website once a day (and once at start-up). If any of the four retail prices differ from
today's prices, it adds a new revision from today, marked `"source": "cpc"`. If the page
can't be loaded or the four prices can't be found, it logs that and changes nothing.
If a super admin already added a revision for today, that one is kept.

- `CPC_PRICE_URL`: the page to read (default `https://ceypetco.gov.lk/marketing-sales/`).
- `CPC_PRICE_SYNC_HOURS`: how often to check (default 24).

Check this job before relying on it, and after any redesign of Ceylon Petroleum's site.
It reads the page's text and looks for each fuel name followed by a price, so a change
in how the site shows prices can stop it working. When that happens it only logs
"could not find all four prices" and nothing is changed. Watch the server log for
`fuel price update:` lines. If the site loads its prices with JavaScript, the page text
won't hold them; point `CPC_PRICE_URL` at a page that does, or keep entering prices by hand.

## Files

```
Cargo.toml              packages the project uses
.env.example            the settings to copy into .env (never commit .env)
migrations/0001_init.sql   the tables
migrations/0002_fuel_prices.sql   fuel prices by date, fuel types, price source
src/main.rs             starts the server
src/state.rs            what every route can reach (database, token keys)
src/auth.rs             password hashing, tokens, the "must be logged in" check
src/db.rs               database connection and migrations
src/price_sync.rs       the daily fuel price update
src/models.rs           data shapes and input checks
src/error.rs            turns errors into JSON replies
src/routes/mod.rs       joins all routes together
src/routes/auth.rs      sign up, log in, me
src/routes/admin.rs     super admin stats
src/routes/vehicles.rs  vehicles
src/routes/fuel.rs      fuel fill-ups (litres from rupees, km since last, km/L)
src/routes/fuel_prices.rs  fuel prices by date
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
