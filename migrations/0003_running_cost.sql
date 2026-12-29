-- Running cost per km, like a "cost per kilometre" sheet: each item (oil, tyres,
-- insurance ...) costs cost_rs and lasts interval_km, so it adds cost_rs / interval_km
-- rupees to every km driven. Each vehicle has its own list.
CREATE TABLE cost_items (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    cost_rs     NUMERIC(12,2) NOT NULL CHECK (cost_rs >= 0),
    interval_km INTEGER NOT NULL CHECK (interval_km > 0),
    enabled     BOOLEAN NOT NULL DEFAULT true,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (vehicle_id, name)
);

-- How fuel is counted in the running cost of a vehicle. No row means the defaults:
-- fuel left out; when it is turned on, the price comes from fuel prices by date
-- (the vehicle's fuel type) and km/L from the vehicle's own fill-ups,
-- unless a price or km/L is typed in here.
CREATE TABLE running_cost_settings (
    vehicle_id       UUID PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
    include_fuel     BOOLEAN NOT NULL DEFAULT false,
    fuel_price_per_l NUMERIC(10,2) CHECK (fuel_price_per_l > 0),
    km_per_l         NUMERIC(6,2) CHECK (km_per_l > 0),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
