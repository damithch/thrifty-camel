-- Accounts. role is 'user' or 'super_admin' (for the admin area).
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name          TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'super_admin')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Vehicles: one row per car, van or bike. Each belongs to one user;
-- fuel, trips, services and reminders belong to a vehicle.
CREATE TABLE vehicles (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    plate             TEXT,
    default_fuel_type TEXT NOT NULL DEFAULT 'petrol',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_user ON vehicles (user_id);

-- Fuel fill-ups. litres, price_per_l and value_rs are all stored;
-- the API works out the third one if only two are sent.
CREATE TABLE fuel_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    date        DATE NOT NULL,
    station     TEXT,
    odometer_km INTEGER NOT NULL CHECK (odometer_km >= 0),
    fuel_type   TEXT NOT NULL,
    litres      NUMERIC(10,3) NOT NULL CHECK (litres > 0),
    price_per_l NUMERIC(10,2) NOT NULL CHECK (price_per_l > 0),
    value_rs    NUMERIC(12,2) NOT NULL CHECK (value_rs >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fuel_logs_vehicle_date ON fuel_logs (vehicle_id, date);

-- Trips: start and end odometer; km is worked out by the database.
CREATE TABLE trips (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id        UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    date              DATE NOT NULL,
    route             TEXT,
    odometer_start_km INTEGER NOT NULL CHECK (odometer_start_km >= 0),
    odometer_end_km   INTEGER NOT NULL,
    km                INTEGER GENERATED ALWAYS AS (odometer_end_km - odometer_start_km) STORED,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (odometer_end_km >= odometer_start_km)
);
CREATE INDEX trips_vehicle_date ON trips (vehicle_id, date);

-- Services and repairs. tags (oil, align, air, fuelf, tune, brake, tyre, other)
-- link a service to the km reminders below.
CREATE TABLE services (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    date        DATE NOT NULL,
    odometer_km INTEGER NOT NULL CHECK (odometer_km >= 0),
    work_done   TEXT NOT NULL,
    place       TEXT,
    cost_rs     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_rs >= 0),
    tags        TEXT[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX services_vehicle_date ON services (vehicle_id, date);

-- Km-based reminders, e.g. "oil every 5000 km". item matches a service tag.
CREATE TABLE service_reminders (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id       UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    item             TEXT NOT NULL,
    interval_km      INTEGER NOT NULL CHECK (interval_km > 0),
    enabled          BOOLEAN NOT NULL DEFAULT true,
    last_km_override INTEGER CHECK (last_km_override >= 0),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (vehicle_id, item)
);
