-- Migration 0001: Add reliable updated_at columns, backfill existing rows, and install triggers
-- IMPORTANT: Run this against production ONLY after review & explicit approval:
--   npx wrangler d1 execute milk-hissab-db --remote --file=migrations/0001_add_sync_updated_at.sql
-- Do NOT re-run on a database where these columns already exist (SQLite ALTER TABLE ADD COLUMN is not idempotent).

-- 1. Expenses
ALTER TABLE expenses ADD COLUMN updated_at TEXT;
UPDATE expenses SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_expenses_ins AFTER INSERT ON expenses FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE expenses SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_expenses_upd AFTER UPDATE ON expenses FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE expenses SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 2. Cylinder Placements
ALTER TABLE cylinder_placements ADD COLUMN updated_at TEXT;
UPDATE cylinder_placements SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_cylinder_placements_ins AFTER INSERT ON cylinder_placements FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE cylinder_placements SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_cylinder_placements_upd AFTER UPDATE ON cylinder_placements FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE cylinder_placements SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 3. Milk Ledger tables
ALTER TABLE milk_suppliers ADD COLUMN updated_at TEXT;
UPDATE milk_suppliers SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_milk_suppliers_ins AFTER INSERT ON milk_suppliers FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE milk_suppliers SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_milk_suppliers_upd AFTER UPDATE ON milk_suppliers FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE milk_suppliers SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE milk_accounts ADD COLUMN created_at TEXT;
UPDATE milk_accounts SET created_at = datetime('now') WHERE created_at IS NULL;
ALTER TABLE milk_accounts ADD COLUMN updated_at TEXT;
UPDATE milk_accounts SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_milk_accounts_ins AFTER INSERT ON milk_accounts FOR EACH ROW WHEN NEW.updated_at IS NULL OR NEW.created_at IS NULL BEGIN
  UPDATE milk_accounts SET created_at = COALESCE(NEW.created_at, datetime('now')), updated_at = COALESCE(NEW.updated_at, NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_milk_accounts_upd AFTER UPDATE ON milk_accounts FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE milk_accounts SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE milk_entries ADD COLUMN created_at TEXT;
UPDATE milk_entries SET created_at = datetime('now') WHERE created_at IS NULL;
ALTER TABLE milk_entries ADD COLUMN updated_at TEXT;
UPDATE milk_entries SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_milk_entries_ins AFTER INSERT ON milk_entries FOR EACH ROW WHEN NEW.updated_at IS NULL OR NEW.created_at IS NULL BEGIN
  UPDATE milk_entries SET created_at = COALESCE(NEW.created_at, datetime('now')), updated_at = COALESCE(NEW.updated_at, NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_milk_entries_upd AFTER UPDATE ON milk_entries FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE milk_entries SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE milk_payments ADD COLUMN updated_at TEXT;
UPDATE milk_payments SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_milk_payments_ins AFTER INSERT ON milk_payments FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE milk_payments SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_milk_payments_upd AFTER UPDATE ON milk_payments FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE milk_payments SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 4. Newspaper Ledger tables
ALTER TABLE newspaper_accounts ADD COLUMN updated_at TEXT;
UPDATE newspaper_accounts SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_accounts_ins AFTER INSERT ON newspaper_accounts FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE newspaper_accounts SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_accounts_upd AFTER UPDATE ON newspaper_accounts FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE newspaper_accounts SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE newspaper_entries ADD COLUMN created_at TEXT;
UPDATE newspaper_entries SET created_at = datetime('now') WHERE created_at IS NULL;
ALTER TABLE newspaper_entries ADD COLUMN updated_at TEXT;
UPDATE newspaper_entries SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_entries_ins AFTER INSERT ON newspaper_entries FOR EACH ROW WHEN NEW.updated_at IS NULL OR NEW.created_at IS NULL BEGIN
  UPDATE newspaper_entries SET created_at = COALESCE(NEW.created_at, datetime('now')), updated_at = COALESCE(NEW.updated_at, NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_entries_upd AFTER UPDATE ON newspaper_entries FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE newspaper_entries SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE newspaper_payments ADD COLUMN updated_at TEXT;
UPDATE newspaper_payments SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_payments_ins AFTER INSERT ON newspaper_payments FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE newspaper_payments SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_newspaper_payments_upd AFTER UPDATE ON newspaper_payments FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE newspaper_payments SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 5. Tuition Fee Tracker tables
ALTER TABLE tuition_students ADD COLUMN updated_at TEXT;
UPDATE tuition_students SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_tuition_students_ins AFTER INSERT ON tuition_students FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE tuition_students SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_tuition_students_upd AFTER UPDATE ON tuition_students FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE tuition_students SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE tuition_sessions ADD COLUMN updated_at TEXT;
UPDATE tuition_sessions SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_tuition_sessions_ins AFTER INSERT ON tuition_sessions FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE tuition_sessions SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_tuition_sessions_upd AFTER UPDATE ON tuition_sessions FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE tuition_sessions SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE tuition_payments ADD COLUMN updated_at TEXT;
UPDATE tuition_payments SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_tuition_payments_ins AFTER INSERT ON tuition_payments FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE tuition_payments SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_tuition_payments_upd AFTER UPDATE ON tuition_payments FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE tuition_payments SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 6. Rent Ledger tables
ALTER TABLE rent_properties ADD COLUMN updated_at TEXT;
UPDATE rent_properties SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_rent_properties_ins AFTER INSERT ON rent_properties FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE rent_properties SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_rent_properties_upd AFTER UPDATE ON rent_properties FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE rent_properties SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE rent_charges ADD COLUMN updated_at TEXT;
UPDATE rent_charges SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_rent_charges_ins AFTER INSERT ON rent_charges FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE rent_charges SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_rent_charges_upd AFTER UPDATE ON rent_charges FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE rent_charges SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE rent_payments ADD COLUMN updated_at TEXT;
UPDATE rent_payments SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_rent_payments_ins AFTER INSERT ON rent_payments FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE rent_payments SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_rent_payments_upd AFTER UPDATE ON rent_payments FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE rent_payments SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 7. Subscriptions tables
ALTER TABLE subscriptions ADD COLUMN updated_at TEXT;
UPDATE subscriptions SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_subscriptions_ins AFTER INSERT ON subscriptions FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE subscriptions SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_subscriptions_upd AFTER UPDATE ON subscriptions FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE subscriptions SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE subscription_payments ADD COLUMN updated_at TEXT;
UPDATE subscription_payments SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_subscription_payments_ins AFTER INSERT ON subscription_payments FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE subscription_payments SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_subscription_payments_upd AFTER UPDATE ON subscription_payments FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE subscription_payments SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- 8. Habit Tracker tables
ALTER TABLE habits ADD COLUMN updated_at TEXT;
UPDATE habits SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_habits_ins AFTER INSERT ON habits FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE habits SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_habits_upd AFTER UPDATE ON habits FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE habits SET updated_at = datetime('now') WHERE id = NEW.id;
END;

ALTER TABLE habit_logs ADD COLUMN updated_at TEXT;
UPDATE habit_logs SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;
CREATE TRIGGER IF NOT EXISTS trg_habit_logs_ins AFTER INSERT ON habit_logs FOR EACH ROW WHEN NEW.updated_at IS NULL BEGIN
  UPDATE habit_logs SET updated_at = COALESCE(NEW.created_at, datetime('now')) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_habit_logs_upd AFTER UPDATE ON habit_logs FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL BEGIN
  UPDATE habit_logs SET updated_at = datetime('now') WHERE id = NEW.id;
END;
