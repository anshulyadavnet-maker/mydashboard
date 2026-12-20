-- Migration 0002: Add Vehicle Service / Insurance / PUC Tracker tables
-- Safe & idempotent (uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS).
-- Run locally first:
--   npx wrangler d1 execute milk-hissab-db --local --file=migrations/0002_add_vehicles.sql
-- Run on production D1 only when ready:
--   npx wrangler d1 execute milk-hissab-db --remote --file=migrations/0002_add_vehicles.sql

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  vehicle_type TEXT CHECK(vehicle_type IN ('bike', 'scooter', 'car', 'ev', 'other')) DEFAULT 'bike',
  reg_number TEXT DEFAULT '',
  fuel_type TEXT CHECK(fuel_type IN ('petrol', 'diesel', 'cng', 'electric', 'hybrid')) DEFAULT 'petrol',
  current_km INTEGER DEFAULT 0,
  service_interval_km INTEGER DEFAULT 3000,
  service_interval_days INTEGER DEFAULT 180,
  next_service_km INTEGER,
  next_service_date TEXT,
  insurance_provider TEXT DEFAULT '',
  insurance_policy_no TEXT DEFAULT '',
  insurance_expiry TEXT,
  puc_expiry TEXT,
  rc_expiry TEXT,
  active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vehicle_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type TEXT CHECK(service_type IN ('regular', 'oil', 'tyre', 'battery', 'repair', 'insurance', 'puc', 'wash', 'other')) DEFAULT 'regular',
  service_date TEXT NOT NULL,
  odometer_km INTEGER,
  cost REAL NOT NULL DEFAULT 0,
  garage_name TEXT DEFAULT '',
  next_due_km INTEGER,
  next_due_date TEXT,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user ON vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_services_vehicle_date ON vehicle_services(vehicle_id, service_date);
