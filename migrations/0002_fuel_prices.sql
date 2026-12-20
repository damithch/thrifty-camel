-- Fuel prices by date. Each row is a price revision that applies from
-- effective_from until the next row. A fuel left empty keeps its earlier price.
-- Shared by all users; only a super admin (or the daily update) changes it.
CREATE TABLE fuel_price_revisions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    effective_from DATE NOT NULL UNIQUE,
    petrol_92      NUMERIC(10,2) CHECK (petrol_92 > 0),
    petrol_95      NUMERIC(10,2) CHECK (petrol_95 > 0),
    auto_diesel    NUMERIC(10,2) CHECK (auto_diesel > 0),
    super_diesel   NUMERIC(10,2) CHECK (super_diesel > 0),
    source         TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'cpc')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (COALESCE(petrol_92, petrol_95, auto_diesel, super_diesel) IS NOT NULL)
);

-- Fuel types are now the four sold in Sri Lanka.
UPDATE vehicles SET default_fuel_type = CASE default_fuel_type
    WHEN 'petrol' THEN 'petrol_92' WHEN 'diesel' THEN 'auto_diesel' ELSE default_fuel_type END;
UPDATE fuel_logs SET fuel_type = CASE fuel_type
    WHEN 'petrol' THEN 'petrol_92' WHEN 'diesel' THEN 'auto_diesel' ELSE fuel_type END;

ALTER TABLE vehicles ALTER COLUMN default_fuel_type SET DEFAULT 'petrol_92';
ALTER TABLE vehicles ADD CONSTRAINT vehicles_fuel_type_check
    CHECK (default_fuel_type IN ('petrol_92', 'petrol_95', 'auto_diesel', 'super_diesel')) NOT VALID;
ALTER TABLE fuel_logs ADD CONSTRAINT fuel_logs_fuel_type_check
    CHECK (fuel_type IN ('petrol_92', 'petrol_95', 'auto_diesel', 'super_diesel')) NOT VALID;

-- Where a fill-up's price came from: 'table' (fuel prices by date) or 'manual' (typed in,
-- e.g. a Lanka IOC or Sinopec fill at a different price).
ALTER TABLE fuel_logs ADD COLUMN price_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (price_source IN ('manual', 'table'));
