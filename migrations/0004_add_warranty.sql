-- Migration 0004: Add Warranty & Expiry Tracker table
-- Safe & idempotent (uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS).
-- Run locally first:
--   npx wrangler d1 execute milk-hissab-db --local --file=migrations/0004_add_warranty.sql
-- Run on production D1 only when ready:
--   npx wrangler d1 execute milk-hissab-db --remote --file=migrations/0004_add_warranty.sql

CREATE TABLE IF NOT EXISTS warranty_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT CHECK(category IN ('appliance', 'electronics', 'amc', 'document', 'insurance', 'membership', 'other')) DEFAULT 'appliance',
  brand TEXT DEFAULT '',
  model_or_ref TEXT DEFAULT '',
  purchase_date TEXT,
  expiry_date TEXT NOT NULL,
  purchase_price REAL DEFAULT 0,
  seller TEXT DEFAULT '',
  service_contact TEXT DEFAULT '',
  remind_days INTEGER DEFAULT 30,
  status TEXT CHECK(status IN ('active', 'claimed', 'renewed', 'archived')) DEFAULT 'active',
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_warranty_items_user ON warranty_items(user_id);
CREATE INDEX IF NOT EXISTS idx_warranty_items_expiry ON warranty_items(user_id, expiry_date);
