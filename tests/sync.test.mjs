import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const ROOT = process.cwd();

function createD1Adapter(sqliteDb) {
  function wrapStatement(sql, boundParams = []) {
    return {
      bind(...params) {
        return wrapStatement(sql, params);
      },
      async all() {
        const stmt = sqliteDb.prepare(sql);
        const results = stmt.all(...boundParams);
        return { results, success: true, meta: { changes: 0, last_row_id: 0 } };
      },
      async first() {
        const stmt = sqliteDb.prepare(sql);
        return stmt.get(...boundParams) ?? null;
      },
      async run() {
        const stmt = sqliteDb.prepare(sql);
        const info = stmt.run(...boundParams);
        return {
          success: true,
          meta: {
            changes: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0),
          },
        };
      },
    };
  }

  return {
    prepare(sql) {
      return wrapStatement(sql);
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

let syncHandlerModule;
async function loadSyncRoute() {
  if (syncHandlerModule) return syncHandlerModule;
  const outFile = path.join(ROOT, '.astro', 'test-sync-bundle.mjs');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src', 'pages', 'api', 'sync.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'esm',
    target: 'es2022',
    outfile: outFile,
    external: ['astro', 'jose', 'bcryptjs'],
  });
  syncHandlerModule = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
  return syncHandlerModule;
}

function setupSeededDatabase({ withMigration = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  if (withMigration) {
    // Seed a legacy pre-migration schema subset + full tables via schema.sql
    const schemaSql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
    sqlite.exec(schemaSql);
  } else {
    // Simulate pre-migration production tables WITHOUT updated_at on expenses/habits/etc.
    sqlite.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT, token_version INTEGER DEFAULT 1, vault_salt TEXT DEFAULT '', vault_verifier TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT, content TEXT NOT NULL, color TEXT DEFAULT '#ffffff', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE note_tags (id INTEGER PRIMARY KEY AUTOINCREMENT, note_id INTEGER NOT NULL, tag TEXT NOT NULL);
      CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount REAL NOT NULL, category TEXT NOT NULL, note TEXT, expense_date TEXT NOT NULL, color TEXT DEFAULT '#ffffff', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE milk_suppliers (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE milk_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
      INSERT INTO milk_categories (id, user_id, name) VALUES (1, NULL, 'Cow'), (2, NULL, 'Buffalo');
      CREATE TABLE milk_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, milksupplier_id INTEGER NOT NULL, category_id INTEGER NOT NULL, rate REAL NOT NULL, autogen_quantity REAL DEFAULT 0, autogen_daily INTEGER DEFAULT 0, autogen_time TEXT DEFAULT '07:30', year INTEGER NOT NULL, month INTEGER NOT NULL, start_date TEXT, end_date TEXT, active INTEGER DEFAULT 1);
      CREATE TABLE milk_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, entry_date TEXT NOT NULL, quantity REAL NOT NULL DEFAULT 0, entry_type TEXT DEFAULT 'auto', note TEXT);
      CREATE TABLE milk_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, amount REAL NOT NULL, payment_date TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cylinder_placements (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, estimated_days INTEGER DEFAULT 45, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cylinders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, provider TEXT NOT NULL, booking_number TEXT, booking_date TEXT NOT NULL, delivery_date TEXT, start_date TEXT, empty_date TEXT, price REAL DEFAULT 0, subsidy REAL DEFAULT 0, weight REAL DEFAULT 14.2, status TEXT DEFAULT 'booked', placement_id INTEGER, notes TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE newspaper_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, rate_weekday REAL DEFAULT 5, rate_sunday REAL DEFAULT 7, active INTEGER DEFAULT 1, start_date TEXT, end_date TEXT, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE newspaper_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, entry_date TEXT NOT NULL, status TEXT DEFAULT 'delivered', note TEXT);
      CREATE TABLE newspaper_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, amount REAL NOT NULL, payment_date TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE tuition_students (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, student_name TEXT NOT NULL, subject TEXT DEFAULT '', class_grade TEXT DEFAULT '', phone TEXT DEFAULT '', billing_model TEXT DEFAULT 'monthly', fee_rate REAL DEFAULT 0, due_day INTEGER DEFAULT 5, start_date TEXT, active INTEGER DEFAULT 1, notes TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE tuition_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, session_date TEXT NOT NULL, hours REAL DEFAULT 1, status TEXT DEFAULT 'attended', topic TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE tuition_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, amount REAL NOT NULL, payment_date TEXT NOT NULL, fee_month TEXT NOT NULL, payment_mode TEXT DEFAULT 'UPI', receipt_no TEXT DEFAULT '', note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE rent_properties (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, role TEXT DEFAULT 'landlord', property_name TEXT NOT NULL, party_name TEXT DEFAULT '', phone TEXT DEFAULT '', monthly_rent REAL DEFAULT 0, security_deposit REAL DEFAULT 0, due_day INTEGER DEFAULT 5, agreement_start TEXT, agreement_end TEXT, notice_days INTEGER DEFAULT 30, checklist_json TEXT DEFAULT '{}', active INTEGER DEFAULT 1, notes TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE rent_charges (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, rent_month TEXT NOT NULL, charge_type TEXT DEFAULT 'utility', title TEXT NOT NULL, amount REAL DEFAULT 0, charge_date TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE rent_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, rent_month TEXT NOT NULL, amount REAL NOT NULL, payment_date TEXT NOT NULL, payment_mode TEXT DEFAULT 'UPI', receipt_no TEXT DEFAULT '', note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE subscriptions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT DEFAULT 'other', amount REAL DEFAULT 0, billing_cycle TEXT DEFAULT 'monthly', next_renewal TEXT NOT NULL, remind_days INTEGER DEFAULT 3, payment_method TEXT DEFAULT '', auto_renew INTEGER DEFAULT 1, status TEXT DEFAULT 'active', manage_url TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE subscription_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, subscription_id INTEGER NOT NULL, amount REAL NOT NULL, paid_date TEXT NOT NULL, payment_method TEXT DEFAULT '', note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE habits (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, icon TEXT DEFAULT '⚡', color TEXT DEFAULT '#06b6d4', frequency TEXT DEFAULT 'daily', target_per_week INTEGER DEFAULT 7, reminder_time TEXT DEFAULT '', active INTEGER DEFAULT 1, notes TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE habit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, habit_id INTEGER NOT NULL, log_date TEXT NOT NULL, status TEXT DEFAULT 'done', note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    `);
    sqlite.exec(fs.readFileSync(path.join(ROOT, 'migrations', '0002_add_vehicles.sql'), 'utf8'));
    sqlite.exec(fs.readFileSync(path.join(ROOT, 'migrations', '0003_add_udhar.sql'), 'utf8'));
    sqlite.exec(fs.readFileSync(path.join(ROOT, 'migrations', '0004_add_warranty.sql'), 'utf8'));
  }

  sqlite.exec(`
    INSERT INTO users (id, email, password_hash, name) VALUES
      (1, 'alice@example.invalid', 'hash1', 'Alice'),
      (2, 'bob@example.invalid', 'hash2', 'Bob');

    INSERT INTO notes (id, user_id, title, content, color) VALUES
      (10, 1, 'Alice Note', 'Buy milk', '#ffeb3b'),
      (11, 2, 'Bob Secret Note', 'Private to Bob', '#ffffff');
    INSERT INTO note_tags (note_id, tag) VALUES (10, 'home'), (10, 'urgent'), (11, 'secret');

    INSERT INTO expenses (id, user_id, amount, category, note, expense_date, color) VALUES
      (20, 1, 250.5, 'Food', 'Lunch', '2026-12-16', '#ff8a80'),
      (21, 2, 9999, 'Rent', 'Bob expense', '2026-12-16', '#ffffff');

    INSERT INTO habits (id, user_id, title, frequency) VALUES
      (30, 1, 'Read 20m', 'daily'),
      (31, 2, 'Bob Habit', 'weekly');
    INSERT INTO habit_logs (id, habit_id, log_date, status) VALUES
      (300, 30, '2026-12-16', 'done'),
      (301, 31, '2026-12-16', 'done');

    INSERT INTO cylinder_placements (id, user_id, name, estimated_days) VALUES
      (40, 1, 'Kitchen', 45),
      (41, 2, 'Bob Kitchen', 30);
    INSERT INTO cylinders (id, user_id, provider, booking_date, price, status, placement_id) VALUES
      (400, 1, 'Indane', '2026-12-01', 900, 'active', 40),
      (401, 2, 'HP', '2026-12-02', 910, 'booked', 41);

    INSERT INTO milk_suppliers (id, user_id, name) VALUES (50, 1, 'Aadhar'), (51, 2, 'BobDairy');
    INSERT INTO milk_accounts (id, user_id, milksupplier_id, category_id, rate, autogen_quantity, autogen_daily, autogen_time, year, month, active) VALUES
      (500, 1, 50, 2, 65, 2, 1, '06:30', 2026, 12, 1),
      (501, 2, 51, 1, 55, 1, 1, '07:00', 2026, 12, 1);
    INSERT INTO milk_entries (id, account_id, entry_date, quantity, entry_type) VALUES
      (5000, 500, '2026-12-16', 2, 'auto'),
      (5001, 501, '2026-12-16', 1, 'auto');
    INSERT INTO milk_payments (id, account_id, amount, payment_date, note) VALUES
      (5100, 500, 1000, '2026-12-10', 'UPI'),
      (5101, 501, 500, '2026-12-10', 'Cash');

    INSERT INTO newspaper_accounts (id, user_id, name, rate_weekday, rate_sunday) VALUES
      (60, 1, 'TOI', 5, 7),
      (61, 2, 'BobPaper', 6, 8);
    INSERT INTO newspaper_entries (id, account_id, entry_date, status) VALUES
      (600, 60, '2026-12-16', 'delivered'),
      (601, 61, '2026-12-16', 'skipped');
    INSERT INTO newspaper_payments (id, account_id, amount, payment_date) VALUES
      (610, 60, 200, '2026-12-05'),
      (611, 61, 300, '2026-12-05');

    INSERT INTO tuition_students (id, user_id, student_name, subject, fee_rate) VALUES
      (70, 1, 'Aarav', 'Math', 1500),
      (71, 2, 'BobStudent', 'Science', 2000);
    INSERT INTO tuition_sessions (id, student_id, session_date, hours, status) VALUES
      (700, 70, '2026-12-16', 1.5, 'attended'),
      (701, 71, '2026-12-16', 2, 'attended');
    INSERT INTO tuition_payments (id, student_id, amount, payment_date, fee_month) VALUES
      (710, 70, 1500, '2026-12-05', '2026-12'),
      (711, 71, 2000, '2026-12-05', '2026-12');

    INSERT INTO rent_properties (id, user_id, role, property_name, party_name, monthly_rent, checklist_json) VALUES
      (80, 1, 'tenant', 'Flat 2B', 'Sharma', 12000, '{"agreement_signed":true}'),
      (81, 2, 'landlord', 'Bob Flat', 'Tenant', 15000, '{}');
    INSERT INTO rent_charges (id, property_id, rent_month, charge_type, title, amount, charge_date) VALUES
      (800, 80, '2026-12', 'utility', 'Water', 300, '2026-12-02'),
      (801, 81, '2026-12', 'repair', 'Tap', 500, '2026-12-02');
    INSERT INTO rent_payments (id, property_id, rent_month, amount, payment_date) VALUES
      (810, 80, '2026-12', 12300, '2026-12-05'),
      (811, 81, '2026-12', 15000, '2026-12-05');

    INSERT INTO subscriptions (id, user_id, name, category, amount, billing_cycle, next_renewal) VALUES
      (90, 1, 'Spotify', 'music', 119, 'monthly', '2026-12-20'),
      (91, 2, 'Netflix', 'streaming', 649, 'monthly', '2026-12-22');
    INSERT INTO subscription_payments (id, subscription_id, amount, paid_date) VALUES
      (900, 90, 119, '2026-11-20'),
      (901, 91, 649, '2026-11-22');

    INSERT INTO vehicles (id, user_id, name, vehicle_type, reg_number, fuel_type, current_km, insurance_expiry, puc_expiry) VALUES
      (100, 1, 'Activa 6G', 'scooter', 'UP32AB1234', 'petrol', 12400, '2027-01-10', '2026-12-28'),
      (101, 2, 'Bob Car', 'car', 'DL01CD5678', 'diesel', 45000, '2027-03-01', '2027-02-01');
    INSERT INTO vehicle_services (id, vehicle_id, service_type, service_date, odometer_km, cost, garage_name) VALUES
      (1000, 100, 'regular', '2026-10-01', 11000, 950, 'Honda Care'),
      (1001, 101, 'oil', '2026-10-05', 44000, 3500, 'City Auto');

    INSERT INTO udhar_entries (id, user_id, direction, person_name, phone, principal, due_date, status) VALUES
      (110, 1, 'lent', 'Rahul', '9876543210', 2500, '2026-12-25', 'open'),
      (111, 2, 'borrowed', 'BobFriend', '9999999999', 5000, '2026-12-30', 'open');
    INSERT INTO udhar_payments (id, entry_id, amount, payment_date, payment_mode) VALUES
      (1100, 110, 500, '2026-12-10', 'UPI'),
      (1101, 111, 1000, '2026-12-10', 'Cash');
    INSERT INTO emi_loans (id, user_id, loan_name, lender, principal, interest_rate, emi_amount, total_months, paid_months, due_day) VALUES
      (120, 1, 'Bike EMI', 'HDFC', 80000, 10.5, 3700, 24, 6, 5),
      (121, 2, 'Bob Loan', 'SBI', 100000, 9.0, 5000, 24, 2, 10);
    INSERT INTO emi_payments (id, loan_id, amount, paid_date, installment_no) VALUES
      (1200, 120, 3700, '2026-12-05', 6),
      (1201, 121, 5000, '2026-12-10', 2);

    INSERT INTO warranty_items (id, user_id, item_name, category, brand, purchase_date, expiry_date, purchase_price, remind_days, status) VALUES
      (130, 1, 'LG Split AC', 'appliance', 'LG', '2026-01-10', '2027-01-10', 38000, 30, 'active'),
      (131, 2, 'Bob Laptop', 'electronics', 'Dell', '2025-12-01', '2026-12-01', 65000, 30, 'active');
  `);

  return sqlite;
}

function callSync(handlerMod, db, urlStr, user) {
  return handlerMod.GET({
    request: new Request(urlStr, { method: 'GET' }),
    locals: { user, runtime: { env: { DB: db } } },
  });
}

test('GET /api/sync rejects unauthenticated callers with 401', async () => {
  const { GET } = await loadSyncRoute();
  const sqlite = setupSeededDatabase();
  const db = createD1Adapter(sqlite);

  const res = await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=notes', null);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.success, false);
});

test('GET /api/sync rejects missing tool, unsupported tool, and passwords with 400', async () => {
  const { GET } = await loadSyncRoute();
  const sqlite = setupSeededDatabase();
  const db = createD1Adapter(sqlite);
  const user1 = { userId: 1, email: 'alice@example.invalid' };

  const missingRes = await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync', user1);
  assert.equal(missingRes.status, 400);
  assert.equal((await missingRes.json()).code, 'MISSING_TOOL');

  const invalidRes = await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=unknown_app', user1);
  assert.equal(invalidRes.status, 400);
  const invalidBody = await invalidRes.json();
  assert.equal(invalidBody.code, 'INVALID_TOOL');
  assert.ok(Array.isArray(invalidBody.supported_tools));

  const pwdRes = await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=passwords', user1);
  assert.equal(pwdRes.status, 400);
  const pwdBody = await pwdRes.json();
  assert.equal(pwdBody.success, false);
  assert.equal(pwdBody.code, 'TOOL_UNSUPPORTED');
});

test('GET /api/sync enforces strict user isolation and expected response shapes across all 12 tools', async () => {
  const { GET } = await loadSyncRoute();
  const sqlite = setupSeededDatabase({ withMigration: true });
  const db = createD1Adapter(sqlite);
  const user1 = { userId: 1, email: 'alice@example.invalid' };

  const expectedTools = [
    'notes',
    'expenses',
    'habits',
    'cylinder',
    'milk',
    'newspaper',
    'tuition',
    'rent',
    'subscriptions',
    'vehicles',
    'udhar',
    'warranty',
  ];

  for (const tool of expectedTools) {
    const res = await callSync({ GET }, db, `https://mydashboard.co.in/api/sync?tool=${tool}`, user1);
    assert.equal(res.status, 200, `Expected 200 for tool=${tool}`);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.tool, tool);
    assert.ok(Array.isArray(body.items), `items should be an array for tool=${tool}`);
    const expectedLen = tool === 'udhar' ? 2 : 1; // 1 udhar_entry + 1 emi_loan
    assert.equal(body.items.length, expectedLen, `User 1 must only receive ${expectedLen} item(s) for tool=${tool}`);
    for (const item of body.items) {
      assert.equal(item.user_id, 1, `User isolation violated for tool=${tool}`);
    }
  }

  // Spot-check nested child records and parsed types
  const notesBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=notes', user1)).json();
  assert.deepEqual(notesBody.items[0].tags, ['home', 'urgent']);

  const habitsBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=habits', user1)).json();
  assert.equal(habitsBody.items[0].logs.length, 1);
  assert.equal(habitsBody.items[0].logs[0].habit_id, 30);

  const milkBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=milk', user1)).json();
  assert.equal(milkBody.items[0].milksupplier_name, 'Aadhar');
  assert.equal(milkBody.items[0].entries.length, 1);
  assert.equal(milkBody.items[0].payments.length, 1);

  const rentBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=rent', user1)).json();
  assert.equal(rentBody.items[0].checklist.agreement_signed, true);
  assert.equal(rentBody.items[0].charges.length, 1);
  assert.equal(rentBody.items[0].payments.length, 1);

  const vehiclesBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=vehicles', user1)).json();
  assert.equal(vehiclesBody.items[0].name, 'Activa 6G');
  assert.equal(vehiclesBody.items[0].services.length, 1);
  assert.equal(vehiclesBody.items[0].services[0].garage_name, 'Honda Care');

  const udharBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=udhar', user1)).json();
  const udharItem = udharBody.items.find((i) => i.record_type === 'udhar');
  const emiItem = udharBody.items.find((i) => i.record_type === 'emi');
  assert.equal(udharItem.person_name, 'Rahul');
  assert.equal(udharItem.payments.length, 1);
  assert.equal(emiItem.loan_name, 'Bike EMI');
  assert.equal(emiItem.payments.length, 1);

  const warrantyBody = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=warranty', user1)).json();
  assert.equal(warrantyBody.items[0].item_name, 'LG Split AC');
  assert.equal(warrantyBody.items[0].brand, 'LG');
  assert.equal(warrantyBody.items[0].purchase_price, 38000);
});

test('GET /api/sync stays backward-compatible before migration AND migration preserves data + triggers update updated_at', async () => {
  const { GET } = await loadSyncRoute();
  const sqlite = setupSeededDatabase({ withMigration: false });
  const db = createD1Adapter(sqlite);
  const user1 = { userId: 1, email: 'alice@example.invalid' };

  // 1. Pre-migration schema works without crashing
  const preExpenses = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=expenses', user1)).json();
  assert.equal(preExpenses.items.length, 1);
  assert.equal(preExpenses.items[0].amount, 250.5);

  const preMilk = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=milk', user1)).json();
  assert.equal(preMilk.items.length, 1);

  // 2. Apply documented migration and verify existing data preservation + trigger behavior
  const migrationSql = fs.readFileSync(
    path.join(ROOT, 'migrations', '0001_add_sync_updated_at.sql'),
    'utf8'
  );
  sqlite.exec(migrationSql);

  const postExpenses = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=expenses', user1)).json();
  assert.equal(postExpenses.items.length, 1);
  assert.ok(postExpenses.items[0].updated_at, 'Backfilled updated_at must be present');

  // Simulate an existing web edit with an older updated_at timestamp and confirm trigger bumps it
  sqlite.exec(`UPDATE expenses SET updated_at = '2020-01-01 00:00:00' WHERE id = 20`);
  sqlite.exec(`UPDATE expenses SET amount = 300 WHERE id = 20`);
  const afterUpdate = sqlite.prepare('SELECT amount, updated_at FROM expenses WHERE id = 20').get();
  assert.equal(afterUpdate.amount, 300);
  assert.notEqual(afterUpdate.updated_at, '2020-01-01 00:00:00', 'Trigger should bump updated_at on edit');
});

test('GET /api/sync supports ?since= incremental timestamp filtering without dropping edited items', async () => {
  const { GET } = await loadSyncRoute();
  const sqlite = setupSeededDatabase({ withMigration: true });
  const db = createD1Adapter(sqlite);
  const user1 = { userId: 1, email: 'alice@example.invalid' };

  sqlite.exec(`
    INSERT INTO notes (id, user_id, title, content, created_at, updated_at)
    VALUES (12, 1, 'Older Note', 'Old body', '2025-01-01 00:00:00', '2025-01-01 00:00:00');
  `);

  const allRes = await (await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=notes', user1)).json();
  assert.equal(allRes.items.length, 2);

  const deltaRes = await (
    await callSync({ GET }, db, 'https://mydashboard.co.in/api/sync?tool=notes&since=2026-01-01T00:00:00Z', user1)
  ).json();
  assert.equal(deltaRes.items.length, 1);
  assert.equal(deltaRes.items[0].id, 10);
});
