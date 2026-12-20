-- Migration 0003: Add Udhar & EMI Tracker tables
-- Safe & idempotent (uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS).
-- Run locally first:
--   npx wrangler d1 execute milk-hissab-db --local --file=migrations/0003_add_udhar.sql
-- Run on production D1 only when ready:
--   npx wrangler d1 execute milk-hissab-db --remote --file=migrations/0003_add_udhar.sql

CREATE TABLE IF NOT EXISTS udhar_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction TEXT CHECK(direction IN ('lent', 'borrowed')) DEFAULT 'lent',
  person_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  principal REAL NOT NULL DEFAULT 0,
  due_date TEXT,
  status TEXT CHECK(status IN ('open', 'settled')) DEFAULT 'open',
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS udhar_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES udhar_entries(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  payment_mode TEXT DEFAULT 'UPI',
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emi_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  loan_name TEXT NOT NULL,
  lender TEXT DEFAULT '',
  principal REAL NOT NULL DEFAULT 0,
  interest_rate REAL DEFAULT 0,
  emi_amount REAL NOT NULL DEFAULT 0,
  total_months INTEGER NOT NULL DEFAULT 12,
  paid_months INTEGER NOT NULL DEFAULT 0,
  due_day INTEGER DEFAULT 5,
  start_date TEXT,
  active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emi_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL REFERENCES emi_loans(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  paid_date TEXT NOT NULL,
  installment_no INTEGER,
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_udhar_entries_user ON udhar_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_udhar_payments_entry ON udhar_payments(entry_id);
CREATE INDEX IF NOT EXISTS idx_emi_loans_user ON emi_loans(user_id);
CREATE INDEX IF NOT EXISTS idx_emi_payments_loan ON emi_payments(loan_id);
