-- Milk Hissab Database Schema for Cloudflare D1 (SQLite)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT,
  token_version INTEGER DEFAULT 1,
  vault_salt TEXT DEFAULT '',
  vault_verifier TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS milk_suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS milk_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO milk_categories (id, user_id, name) VALUES (1, NULL, 'Cow');
INSERT OR IGNORE INTO milk_categories (id, user_id, name) VALUES (2, NULL, 'Buffalo');
INSERT OR IGNORE INTO milk_categories (id, user_id, name) VALUES (3, NULL, 'Mixed');

CREATE TABLE IF NOT EXISTS milk_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milksupplier_id INTEGER NOT NULL REFERENCES milk_suppliers(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES milk_categories(id),
  rate REAL NOT NULL DEFAULT 0,
  autogen_quantity REAL DEFAULT 0,
  autogen_daily INTEGER DEFAULT 0,
  autogen_time TEXT DEFAULT '07:30',
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  start_date TEXT,
  end_date TEXT,
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, milksupplier_id, category_id, autogen_time, year, month)
);

CREATE TABLE IF NOT EXISTS milk_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES milk_accounts(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 0,
  entry_type TEXT DEFAULT 'auto',
  note TEXT DEFAULT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(account_id, entry_date)
);

CREATE TABLE IF NOT EXISTS milk_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES milk_accounts(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Notes and Tags
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT,
  content TEXT NOT NULL,
  color TEXT DEFAULT '#ffffff',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS note_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  UNIQUE(note_id, tag)
);

-- Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  category TEXT NOT NULL,
  note TEXT,
  expense_date TEXT NOT NULL,
  color TEXT DEFAULT '#ffffff',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Passwords
CREATE TABLE IF NOT EXISTS passwords (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_name TEXT NOT NULL, -- Website/App
  service_id TEXT,           -- User ID
  email TEXT,
  password TEXT NOT NULL,
  category TEXT NOT NULL,
  color TEXT DEFAULT '#ffffff',
  website_url TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id);

-- Password Resets
CREATE TABLE IF NOT EXISTS password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  token TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets(email);
CREATE INDEX IF NOT EXISTS idx_expenses_user ON expenses(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_passwords_user ON passwords(user_id);

CREATE INDEX IF NOT EXISTS idx_accounts_user_date ON milk_accounts(user_id, year, month);
CREATE INDEX IF NOT EXISTS idx_entries_account ON milk_entries(account_id);
CREATE INDEX IF NOT EXISTS idx_payments_account ON milk_payments(account_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_user ON milk_suppliers(user_id);

-- Tool usage tracking table
CREATE TABLE IF NOT EXISTS tool_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL,
  use_count INTEGER DEFAULT 0,
  last_used_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, tool_id)
);

CREATE INDEX IF NOT EXISTS idx_tool_usage_user ON tool_usage(user_id);

-- Cylinder Placements (Locations like Kitchen, Geyser)
CREATE TABLE IF NOT EXISTS cylinder_placements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  estimated_days INTEGER NOT NULL DEFAULT 45,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);

-- Individual Cylinder tracking
CREATE TABLE IF NOT EXISTS cylinders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  booking_number TEXT,
  booking_date TEXT NOT NULL,
  delivery_date TEXT,
  start_date TEXT,
  empty_date TEXT,
  price REAL NOT NULL DEFAULT 0,
  subsidy REAL DEFAULT 0,
  weight REAL DEFAULT 14.2,
  status TEXT CHECK(status IN ('booked', 'delivered', 'active', 'empty')) DEFAULT 'booked',
  placement_id INTEGER REFERENCES cylinder_placements(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cylinder_placements_user ON cylinder_placements(user_id);
CREATE INDEX IF NOT EXISTS idx_cylinders_user ON cylinders(user_id);
CREATE INDEX IF NOT EXISTS idx_cylinders_status ON cylinders(status);

-- Daily Visitors Tracking Table
CREATE TABLE IF NOT EXISTS daily_visitors (
  visit_date TEXT PRIMARY KEY, -- YYYY-MM-DD
  viewer_count INTEGER DEFAULT 0
);

-- Newspaper Subscriptions (weekday/Sunday pricing)
CREATE TABLE IF NOT EXISTS newspaper_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                  -- e.g. "Times of India", "Economic Times"
  rate_weekday REAL NOT NULL DEFAULT 5.0,  -- Monday-Saturday rate
  rate_sunday REAL NOT NULL DEFAULT 7.0,   -- Sunday rate
  active INTEGER DEFAULT 1,            -- Active subscription status
  start_date TEXT,                     -- Track subscription span
  end_date TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Daily Newspaper Delivery Log
CREATE TABLE IF NOT EXISTS newspaper_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES newspaper_accounts(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,            -- YYYY-MM-DD
  status TEXT CHECK(status IN ('delivered', 'skipped', 'vacation')) DEFAULT 'delivered',
  note TEXT,                           -- Reason for skips or vacations
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(account_id, entry_date)
);

-- Newspaper Vendor Payments
CREATE TABLE IF NOT EXISTS newspaper_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES newspaper_accounts(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,          -- YYYY-MM-DD
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Database Indices for Query Speed
CREATE INDEX IF NOT EXISTS idx_newspaper_accounts_user ON newspaper_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_newspaper_entries_account ON newspaper_entries(account_id);
CREATE INDEX IF NOT EXISTS idx_newspaper_payments_account ON newspaper_payments(account_id);

-- Rate Limiting Table
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

-- Tuition Fee Tracker Tables
CREATE TABLE IF NOT EXISTS tuition_students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  class_grade TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  billing_model TEXT CHECK(billing_model IN ('monthly', 'per_class', 'hourly')) DEFAULT 'monthly',
  fee_rate REAL NOT NULL DEFAULT 0,
  due_day INTEGER DEFAULT 5,
  start_date TEXT,
  active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tuition_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES tuition_students(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  hours REAL NOT NULL DEFAULT 1,
  status TEXT CHECK(status IN ('attended', 'missed', 'cancelled')) DEFAULT 'attended',
  topic TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tuition_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES tuition_students(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  fee_month TEXT NOT NULL,
  payment_mode TEXT DEFAULT 'UPI',
  receipt_no TEXT DEFAULT '',
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tuition_students_user ON tuition_students(user_id);
CREATE INDEX IF NOT EXISTS idx_tuition_sessions_student_date ON tuition_sessions(student_id, session_date);
CREATE INDEX IF NOT EXISTS idx_tuition_payments_student_month ON tuition_payments(student_id, fee_month);

-- Rent Ledger Tables
CREATE TABLE IF NOT EXISTS rent_properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT CHECK(role IN ('landlord', 'tenant')) DEFAULT 'landlord',
  property_name TEXT NOT NULL,
  party_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  monthly_rent REAL NOT NULL DEFAULT 0,
  security_deposit REAL NOT NULL DEFAULT 0,
  due_day INTEGER DEFAULT 5,
  agreement_start TEXT,
  agreement_end TEXT,
  notice_days INTEGER DEFAULT 30,
  checklist_json TEXT DEFAULT '{}',
  active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rent_charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES rent_properties(id) ON DELETE CASCADE,
  rent_month TEXT NOT NULL,
  charge_type TEXT CHECK(charge_type IN ('utility', 'maintenance', 'repair', 'deduction')) DEFAULT 'utility',
  title TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  charge_date TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rent_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES rent_properties(id) ON DELETE CASCADE,
  rent_month TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  payment_mode TEXT DEFAULT 'UPI',
  receipt_no TEXT DEFAULT '',
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rent_properties_user ON rent_properties(user_id);
CREATE INDEX IF NOT EXISTS idx_rent_charges_prop_month ON rent_charges(property_id, rent_month);
CREATE INDEX IF NOT EXISTS idx_rent_payments_prop_month ON rent_payments(property_id, rent_month);

-- Subscription Tracker Tables
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT CHECK(category IN ('streaming', 'music', 'fitness', 'saas', 'domain', 'utility', 'other')) DEFAULT 'other',
  amount REAL NOT NULL DEFAULT 0,
  billing_cycle TEXT CHECK(billing_cycle IN ('weekly', 'monthly', 'quarterly', 'yearly')) DEFAULT 'monthly',
  next_renewal TEXT NOT NULL,
  remind_days INTEGER DEFAULT 3,
  payment_method TEXT DEFAULT '',
  auto_renew INTEGER DEFAULT 1,
  status TEXT CHECK(status IN ('active', 'paused', 'cancelled')) DEFAULT 'active',
  manage_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  paid_date TEXT NOT NULL,
  payment_method TEXT DEFAULT '',
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_sub_payments_sub_date ON subscription_payments(subscription_id, paid_date);

-- Habit Tracker Tables
CREATE TABLE IF NOT EXISTS habits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  icon TEXT DEFAULT '⚡',
  color TEXT DEFAULT '#06b6d4',
  frequency TEXT CHECK(frequency IN ('daily', 'weekly', 'flexible')) DEFAULT 'daily',
  target_per_week INTEGER DEFAULT 7,
  reminder_time TEXT DEFAULT '',
  active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS habit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  log_date TEXT NOT NULL,
  status TEXT CHECK(status IN ('done', 'skipped')) DEFAULT 'done',
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(habit_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id);
CREATE INDEX IF NOT EXISTS idx_habit_logs_habit_date ON habit_logs(habit_id, log_date);

-- Vehicle Service / Insurance / PUC Tracker Tables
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

-- Udhar & EMI Tracker Tables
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

-- Warranty & Expiry Tracker Table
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