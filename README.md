# 🐪 thrifty-camel

**Know what every vehicle really costs.** thrifty-camel is a vehicle expense tracker for Sri Lanka:
log fuel in rupees, daily trips and services by kilometre, and see cost per km, km per litre and
what's due next, for one car or a whole fleet.

- **Backend:** Rust, Axum and Postgres (Neon), in the repo root
- **Web app:** Next.js and Tailwind CSS, in [`web/`](web/README.md)
- The first plan for the project is kept in [`PLAN.md`](PLAN.md)

---

## Features

- **Accounts:** sign up and log in; every user sees only their own vehicles and logs
- **Vehicles:** as many as you like, each with its own usual fuel
- **Fuel in rupees:** enter what you paid; litres are worked out from the pump price on that day (or type the price for a Lanka IOC or Sinopec fill)
- **Km since last fill and km/L** for every fill-up
- **Daily trips** with start and day-end odometer readings
- **Services** with cost, place and the items they count for
- **Km reminders** for oil, alignment, air and fuel filters, tune-up, brakes and tyres: OK, due soon or overdue
- **Running cost per km:** list what the vehicle uses up (oil, tyres, insurance ...) with its price and how many km it lasts; each adds price / km to a cost per km, fuel can be counted too, and every trip and month shows its Km to Rs and the amount to set aside
- **Dashboard and reports:** fuel bought, fuel value, distance, cost per km, km/L and service spend for any date range
- **Fuel prices by date,** kept up to date by the super admin, with an optional daily check of Ceylon Petroleum's prices
- **Super admin** view with counts across all accounts
- **Works on phones:** bottom tab bar with a big + button

## Tech stack

| Part | What it uses |
|---|---|
| API | Rust, [Axum](https://github.com/tokio-rs/axum) 0.8, Tokio |
| Database | Postgres ([Neon](https://neon.tech)), [SQLx](https://github.com/launchbadge/sqlx) with migrations |
| Log-in | Argon2 password hashes, JWT tokens (7 days), roles `user` and `super_admin` |
| Web | [Next.js](https://nextjs.org) 16 (App Router, TypeScript), [Tailwind CSS](https://tailwindcss.com) 4 |
| Web sessions | Token kept in an httpOnly cookie; the Next.js server forwards calls to the API |

## Project structure

```
thrifty-camel/
├── Cargo.toml             Rust packages
├── migrations/            SQL for the tables (runs on start-up)
├── src/
│   ├── main.rs            starts the API server
│   ├── auth.rs            passwords, tokens, the "must be logged in" check
│   ├── price_sync.rs      optional daily fuel price check
│   ├── models.rs          data shapes and input checks
│   └── routes/            vehicles, fuel, fuel prices, trips, services, reports, running cost, admin
├── web/                   the Next.js app (see web/README.md)
│   ├── src/app/           pages: dashboard, logs, reminders, reports, running cost, prices, vehicles, admin
│   ├── src/components/    sidebar, top bar, dialogs
│   └── src/proxy.ts       sends logged-out visitors to the log-in page
└── PLAN.md                the original plan
```

## Getting started

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) 20 or newer, and a Postgres database
(a free [Neon](https://neon.tech) project works, or Postgres on your own computer).

### 1️⃣ Start the API

```bash
cp .env.example .env      # then fill in DATABASE_URL and JWT_SECRET
cargo run
```

It creates the tables on first start and listens on http://localhost:3000.
Check it at http://localhost:3000/health, which should show `{"status":"ok"}`. Run the tests with `cargo test`.

### 2️⃣ Start the web app

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3001, create an account and add your first vehicle.

## Settings

**API (`.env` in the repo root).** Never commit this file.

| Name | What it is |
|---|---|
| `DATABASE_URL` | Your Postgres connection string (keep `?sslmode=require` for Neon) |
| `JWT_SECRET` | A long random string, at least 32 characters (`openssl rand -hex 32`). Changing it logs everyone out |
| `PORT` | Optional, default `3000` |
| `CPC_PRICE_SYNC` | Optional, `true` turns on the daily fuel price check (off by default) |
| `CPC_PRICE_URL`, `CPC_PRICE_SYNC_HOURS` | Optional, the page to read and how often |

**Web (`web/.env.local`).**

| Name | What it is |
|---|---|
| `API_BASE_URL` | Where the API runs, default `http://localhost:3000`. Only the Next.js server reads it |

## Making a super admin

Sign up normally, then run this once in Neon's SQL editor (or `psql`), and log out and in again:

```sql
UPDATE users SET role = 'super_admin' WHERE email = 'you@example.com';
```

The super admin can add and edit fuel prices and sees the admin overview.

## API

All bodies are JSON, dates are `YYYY-MM-DD`, and money comes back as strings like `"5000.00"`.
Everything except `/health`, sign-up and log-in needs `Authorization: Bearer <token>`.

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Server and database check |
| POST | `/api/auth/signup`, `/api/auth/login` | Get a token |
| GET | `/api/auth/me` | The signed-in user |
| GET, POST | `/api/vehicles` | List or add vehicles |
| GET, PUT, DELETE | `/api/vehicles/{id}` | One vehicle (delete also removes its logs) |
| GET, POST | `/api/vehicles/{id}/fuel` | Fill-ups (`?from=&to=` optional) |
| PUT, DELETE | `/api/fuel/{id}` | Change or delete a fill-up |
| GET, POST | `/api/vehicles/{id}/trips` | Trips |
| PUT, DELETE | `/api/trips/{id}` | Change or delete a trip |
| GET, POST | `/api/vehicles/{id}/services` | Services |
| PUT, DELETE | `/api/services/{id}` | Change or delete a service |
| GET, POST | `/api/vehicles/{id}/reminders` | Km reminders |
| GET | `/api/vehicles/{id}/reminders/status` | Next due, km left and status for each reminder |
| PUT, DELETE | `/api/reminders/{id}` | Change or delete a reminder |
| GET | `/api/vehicles/{id}/reports?from=&to=` | Totals for one vehicle |
| GET | `/api/reports?from=&to=` | Totals for all your vehicles |
| GET, POST | `/api/vehicles/{id}/cost-items` | Running-cost items (name, cost_rs, interval_km, enabled) |
| PUT, DELETE | `/api/cost-items/{id}` | Change or delete a running-cost item |
| GET, PUT | `/api/vehicles/{id}/running-cost/settings` | Count fuel or not, typed-in price per litre and km/L |
| GET | `/api/vehicles/{id}/running-cost?from=&to=` | Cost per km, each trip's Km to Rs, total and set-aside amount |
| GET | `/api/fuel-prices`, `/api/fuel-prices/current` | Price history, today's prices (`?date=` optional) |
| POST, PUT, DELETE | `/api/fuel-prices`, `/api/fuel-prices/{id}` | Edit prices (super admin) |
| GET | `/api/admin/stats` | Counts across all accounts (super admin) |

<details>
<summary>Example bodies</summary>

Fuel fill-up (litres are worked out from the price on that date):
```json
{ "date": "2026-12-02", "odometer_km": 41000, "value_rs": 5000, "station": "Malabe" }
```
Add `"price_per_l": 290` for a fill at a different price, or send `litres` instead.

Trip:
```json
{ "date": "2026-12-03", "route": "Home - Malabe", "odometer_start_km": 41000, "odometer_end_km": 41120 }
```

Service (`tags`: oil, align, air, fuelf, tune, brake, tyre, other):
```json
{ "date": "2026-11-20", "odometer_km": 36500, "work_done": "Oil change", "place": "Auto Mart", "cost_rs": 8500, "tags": ["oil"] }
```

Reminder:
```json
{ "item": "oil", "interval_km": 5000, "enabled": true }
```

Fuel price revision (super admin):
```json
{ "effective_from": "2026-12-01", "petrol_92": 299, "petrol_95": 361, "auto_diesel": 283, "super_diesel": 313 }
```
</details>

## Daily fuel price check

With `CPC_PRICE_SYNC=true`, the API reads Ceylon Petroleum Corporation's prices once a day and adds
a new price revision when one of the four retail prices changes. If the page can't be read it only
logs `fuel price update:` and changes nothing. It hasn't been run against the live site yet, so
watch the log the first time you turn it on.

## Roadmap

- [ ] Notebook photo scanning: read a handwritten logbook page and check each line before saving
- [ ] Google sign-in
- [ ] Phone app for Android and iOS
- [ ] Check the daily CPC price sync against the live site
- [ ] Accounts list in the super admin view (needs `GET /api/admin/users`)
- [ ] Log-in rate limit, and CORS limited to the web app's address before going live

## Before going live

- Serve both the API and the web app over HTTPS only.
- Limit CORS in `src/main.rs` to the web app's address.
- Add a rate limit on log-in.

---

Made in Sri Lanka
