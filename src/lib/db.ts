import type { D1Database } from '@cloudflare/workers-types';
import { getLocalDateString } from './milk';

export function getDB(context: any): D1Database {
  // The Astro context can have D1 binding at various paths depending on adapter version
  const db: D1Database | undefined =
    context?.locals?.runtime?.env?.DB ||
    context?.runtime?.env?.DB ||
    context?.locals?.runtime?.env?.milk?.['hissab-db'] ||
    context?.locals?.env?.DB ||
    context?.env?.DB ||
    context?.locals?.DB ||
    context?.DB ||
    context?.locals?.runtime?.cf?.DB ||
    context?.runtime?.cf?.DB;

  if (!db) {
    // Log what's available to debug
    const available = {
      'locals.runtime.env': Object.keys(context?.locals?.runtime?.env || {}),
      'runtime.env': Object.keys(context?.runtime?.env || {}),
      'locals.env': Object.keys(context?.locals?.env || {}),
      'env': Object.keys(context?.env || {}),
      'locals keys': Object.keys(context?.locals || {}),
      'context keys': Object.keys(context || {}),
    };
    throw new Error(
      'D1 Database binding not found. Available bindings: ' +
      JSON.stringify(available) +
      '\nMake sure you run with: npm run dev:build'
    );
  }
  return db;
}

export async function getUserByEmail(db: D1Database, email: string) {
  return await db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first();
}

export async function getUserById(db: D1Database, userId: number) {
  return await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
}

export async function getUserSecurityState(db: D1Database, userId: number) {
  return await db.prepare(
    'SELECT id, token_version, vault_salt, vault_verifier FROM users WHERE id = ?'
  ).bind(userId).first();
}

export async function createUser(db: D1Database, email: string, passwordHash: string, name?: string) {
  const result = await db.prepare(
    'INSERT INTO users (email, password_hash, name, token_version) VALUES (?, ?, ?, 1)'
  ).bind(email, passwordHash, name || '').run();
  return result.meta?.last_row_id;
}

export async function incrementUserTokenVersion(db: D1Database, userId: number) {
  const result = await db.prepare(
    'UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?'
  ).bind(userId).run();
  return result.meta?.changes || 0;
}

export async function createPasswordReset(db: D1Database, email: string, token: string, expiresAt: string) {
  await db.prepare('DELETE FROM password_resets WHERE LOWER(email) = LOWER(?)').bind(email).run();
  const result = await db.prepare(
    'INSERT INTO password_resets (email, token, expires_at) VALUES (?, ?, ?)'
  ).bind(email, token, expiresAt).run();
  return result.meta?.last_row_id;
}

export async function getPasswordReset(db: D1Database, email: string, token: string) {
  return await db.prepare(
    'SELECT * FROM password_resets WHERE LOWER(email) = LOWER(?) AND token = ?'
  ).bind(email, token).first();
}

export async function deletePasswordReset(db: D1Database, email: string) {
  await db.prepare('DELETE FROM password_resets WHERE LOWER(email) = LOWER(?)').bind(email).run();
}

export async function updateUserPassword(db: D1Database, email: string, passwordHash: string) {
  const result = await db.prepare(
    'UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE LOWER(email) = LOWER(?)'
  ).bind(passwordHash, email).run();
  return result.meta?.changes || 0;
}

export async function updateUserPasswordById(db: D1Database, userId: number, passwordHash: string) {
  await db.prepare(
    'UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?'
  ).bind(passwordHash, userId).run();
  const row = await db.prepare('SELECT token_version FROM users WHERE id = ?').bind(userId).first();
  return Number((row as any)?.token_version ?? 1);
}

export async function saveUserVaultSetup(db: D1Database, userId: number, vaultSalt: string, vaultVerifier: string) {
  const result = await db.prepare(
    'UPDATE users SET vault_salt = ?, vault_verifier = ? WHERE id = ?'
  ).bind(vaultSalt, vaultVerifier, userId).run();
  return result.meta?.changes || 0;
}

export async function getSuppliers(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM milk_suppliers WHERE user_id = ? ORDER BY name ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getSupplierByName(db: D1Database, userId: number, name: string) {
  return await db.prepare(
    'SELECT * FROM milk_suppliers WHERE user_id = ? AND name = ?'
  ).bind(userId, name).first();
}

export async function createSupplier(db: D1Database, userId: number, name: string) {
  const result = await db.prepare(
    'INSERT INTO milk_suppliers (user_id, name) VALUES (?, ?)'
  ).bind(userId, name).run();
  return result.meta?.last_row_id;
}

export async function deleteSupplier(db: D1Database, supplierId: number, userId: number) {
  const results = await db.batch([
    db.prepare('DELETE FROM milk_payments WHERE account_id IN (SELECT id FROM milk_accounts WHERE milksupplier_id = ? AND user_id = ?)').bind(supplierId, userId),
    db.prepare('DELETE FROM milk_entries WHERE account_id IN (SELECT id FROM milk_accounts WHERE milksupplier_id = ? AND user_id = ?)').bind(supplierId, userId),
    db.prepare('DELETE FROM milk_accounts WHERE milksupplier_id = ? AND user_id = ?').bind(supplierId, userId),
    db.prepare('DELETE FROM milk_suppliers WHERE id = ? AND user_id = ?').bind(supplierId, userId),
  ]);
  return results[3]?.meta?.changes || 0;
}

export async function getCategories(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM milk_categories WHERE user_id IS NULL OR user_id = ? ORDER BY name ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getAccounts(db: D1Database, userId: number, year: number, month: number) {
  const result = await db.prepare(`
    SELECT a.*, s.name as milksupplier_name, c.name as category_name
    FROM milk_accounts a
    JOIN milk_suppliers s ON a.milksupplier_id = s.id
    JOIN milk_categories c ON a.category_id = c.id
    WHERE a.user_id = ? AND a.year = ? AND a.month = ?
  `).bind(userId, year, month).all();
  return result.results;
}

export async function getAccountById(db: D1Database, accountId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM milk_accounts WHERE id = ? AND user_id = ?'
  ).bind(accountId, userId).first();
}

export async function getLastConfig(db: D1Database, supplierId: number, userId: number) {
  return await db.prepare(`
    SELECT rate, autogen_quantity, category_id
    FROM milk_accounts
    WHERE milksupplier_id = ? AND user_id = ?
    ORDER BY year DESC, month DESC LIMIT 1
  `).bind(supplierId, userId).first();
}

export async function createAccount(db: D1Database, data: any) {
  const result = await db.prepare(`
    INSERT INTO milk_accounts
      (user_id, milksupplier_id, category_id, rate, autogen_quantity, autogen_daily, autogen_time, year, month, start_date, end_date, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(data.userId, data.supplierId, data.categoryId, data.rate,
    data.autogenQuantity, data.autogenDaily, data.autogenTime,
    data.year, data.month, data.startDate, data.endDate, data.active).run();
  return result.meta?.last_row_id;
}

export async function updateAccount(db: D1Database, accountId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE milk_accounts SET
      milksupplier_id = ?, category_id = ?, rate = ?,
      autogen_quantity = ?, autogen_daily = ?, autogen_time = ?,
      start_date = ?, end_date = ?, active = ?
    WHERE id = ? AND user_id = ?
  `).bind(data.supplierId, data.categoryId, data.rate,
    data.autogenQuantity, data.autogenDaily, data.autogenTime,
    data.startDate, data.endDate, data.active, accountId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteAccount(db: D1Database, accountId: number, userId: number) {
  const account = await getAccountById(db, accountId, userId);
  if (!account) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM milk_payments WHERE account_id = ?').bind(accountId),
    db.prepare('DELETE FROM milk_entries WHERE account_id = ?').bind(accountId),
    db.prepare('DELETE FROM milk_accounts WHERE id = ? AND user_id = ?').bind(accountId, userId),
  ]);
  return results[2]?.meta?.changes || 0;
}

export async function checkAccountExists(db: D1Database, userId: number, supplierId: number, categoryId: number, autogenTime: string, year: number, month: number) {
  return await db.prepare(
    'SELECT id FROM milk_accounts WHERE user_id = ? AND milksupplier_id = ? AND category_id = ? AND autogen_time = ? AND year = ? AND month = ?'
  ).bind(userId, supplierId, categoryId, autogenTime, year, month).first();
}

export async function getEntriesForAccount(db: D1Database, accountId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(
    'SELECT entry_date, quantity, entry_type, note FROM milk_entries WHERE account_id = ? AND entry_date >= ? AND entry_date <= ?'
  ).bind(accountId, startDate, endDate).all();
  return result.results;
}

export async function getMilkEntriesForMonth(db: D1Database, userId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT e.account_id, e.entry_date, e.quantity, e.entry_type, e.note
    FROM milk_entries e
    JOIN milk_accounts a ON e.account_id = a.id
    WHERE a.user_id = ? AND a.year = ? AND a.month = ? AND e.entry_date >= ? AND e.entry_date <= ?
  `).bind(userId, year, month, startDate, endDate).all();
  return result.results;
}

export async function getMilkPaymentTotalsForMonth(db: D1Database, userId: number, year: number, month: number) {
  const result = await db.prepare(`
    SELECT p.account_id, COALESCE(SUM(p.amount), 0) as total
    FROM milk_payments p
    JOIN milk_accounts a ON p.account_id = a.id
    WHERE a.user_id = ? AND a.year = ? AND a.month = ?
    GROUP BY p.account_id
  `).bind(userId, year, month).all();
  return result.results;
}

export async function upsertEntry(db: D1Database, accountId: number, entryDate: string, quantity: number, entryType: string, note?: string | null) {
  const cleanNote = (note && note !== 'null' && note !== 'NULL' && note.trim() !== '') ? note.trim() : null;
  await db.prepare(`
    INSERT INTO milk_entries (account_id, entry_date, quantity, entry_type, note)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(account_id, entry_date) DO UPDATE SET quantity = ?, entry_type = ?, note = ?
  `).bind(accountId, entryDate, quantity, entryType, cleanNote, quantity, entryType, cleanNote).run();
}

export async function bulkAutofill(db: D1Database, accountId: number, quantity: number, autogenTime: string, startDate: string, endDate: string, year: number, month: number) {
  const today = getLocalDateString();
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${new Date(year, month, 0).getDate()}`;
  const effectiveEnd = [today, endDate, monthEnd].sort()[0];
  const start = new Date(startDate + 'T00:00:00Z');
  const end = new Date(effectiveEnd + 'T00:00:00Z');
  const existing = await db.prepare(
    'SELECT entry_date FROM milk_entries WHERE account_id = ? AND entry_date >= ? AND entry_date <= ?'
  ).bind(accountId, startDate, effectiveEnd).all();
  const existingDates = new Set((existing.results as any[]).map(r => r.entry_date));
  const now = new Date();
  const [autoHour, autoMin] = autogenTime.split(':').map(Number);
  const stmts: any[] = [];
  const current = new Date(start);
  while (current <= end) {
    const dateStr = current.toISOString().split('T')[0];
    if (existingDates.has(dateStr)) { current.setUTCDate(current.getUTCDate() + 1); continue; }
    if (dateStr === today) {
      const targetTime = new Date(today + `T${String(autoHour).padStart(2, '0')}:${String(autoMin).padStart(2, '0')}:00+05:30`);
      if (now < targetTime) { current.setUTCDate(current.getUTCDate() + 1); continue; }
    }
    stmts.push(db.prepare(
      'INSERT INTO milk_entries (account_id, entry_date, quantity, entry_type) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, entry_date) DO NOTHING'
    ).bind(accountId, dateStr, quantity, 'auto'));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  for (let i = 0; i < stmts.length; i += 50) {
    const batch = stmts.slice(i, i + 50);
    await db.batch(batch);
  }
  return stmts.length;
}

export async function getPaymentsForAccount(db: D1Database, accountId: number) {
  const result = await db.prepare('SELECT SUM(amount) as total FROM milk_payments WHERE account_id = ?').bind(accountId).first();
  return (result as any)?.total || 0;
}

export async function getPaymentHistory(db: D1Database, userId: number, year: number, month: number) {
  const result = await db.prepare(`
    SELECT p.*, s.name as milksupplier_name, c.name as category_name
    FROM milk_payments p
    JOIN milk_accounts a ON p.account_id = a.id
    JOIN milk_suppliers s ON a.milksupplier_id = s.id
    JOIN milk_categories c ON a.category_id = c.id
    WHERE a.user_id = ? AND a.year = ? AND a.month = ?
    ORDER BY p.payment_date DESC, p.id DESC
  `).bind(userId, year, month).all();
  return result.results;
}

export async function createPayment(db: D1Database, accountId: number, amount: number, paymentDate: string, note: string) {
  const result = await db.prepare(
    'INSERT INTO milk_payments (account_id, amount, payment_date, note) VALUES (?, ?, ?, ?)'
  ).bind(accountId, amount, paymentDate, note || '').run();
  return result.meta?.last_row_id;
}

export async function updatePayment(db: D1Database, paymentId: number, userId: number, amount: number, paymentDate: string, note: string) {
  const result = await db.prepare(`
    UPDATE milk_payments SET amount = ?, payment_date = ?, note = ?
    WHERE id = ? AND account_id IN (SELECT id FROM milk_accounts WHERE user_id = ?)
  `).bind(amount, paymentDate, note || '', paymentId, userId).run();
  return result.meta?.changes || 0;
}

export async function deletePayment(db: D1Database, paymentId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM milk_payments
    WHERE id = ? AND account_id IN (SELECT id FROM milk_accounts WHERE user_id = ?)
  `).bind(paymentId, userId).run();
  return result.meta?.changes || 0;
}

// Notes CRUD Helper
export async function ensureNotesTitleColumn(db: D1Database) {
  try {
    await db.prepare('ALTER TABLE notes ADD COLUMN title TEXT').run();
  } catch (e) {
    // Ignore error if column already exists
  }
}

// Notes CRUD
export async function getNotes(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT n.*, group_concat(t.tag) as tags
    FROM notes n
    LEFT JOIN note_tags t ON n.id = t.note_id
    WHERE n.user_id = ?
    GROUP BY n.id
    ORDER BY n.updated_at DESC
  `).bind(userId).all();
  return result.results;
}

export async function createNote(db: D1Database, userId: number, title: string, content: string, color: string, tags: string[]) {
  const result = await db.prepare(
    'INSERT INTO notes (user_id, title, content, color) VALUES (?, ?, ?, ?)'
  ).bind(userId, title || '', content, color).run();
  const noteId = result.meta?.last_row_id;
  if (noteId && tags.length > 0) {
    const stmts = tags.map(tag => 
      db.prepare('INSERT INTO note_tags (note_id, tag) VALUES (?, ?)').bind(noteId, tag.trim())
    );
    await db.batch(stmts);
  }
  return noteId;
}

export async function updateNote(db: D1Database, noteId: number, userId: number, title: string, content: string, color: string, tags: string[]) {
  const result = await db.prepare(
    'UPDATE notes SET title = ?, content = ?, color = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?'
  ).bind(title || '', content, color, noteId, userId).run();

  const changes = result.meta?.changes || 0;
  if (changes === 0) return 0;

  await db.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(noteId).run();
  if (tags.length > 0) {
    const stmts = tags.map(tag => 
      db.prepare('INSERT INTO note_tags (note_id, tag) VALUES (?, ?)').bind(noteId, tag.trim())
    );
    await db.batch(stmts);
  }
  return changes;
}

export async function deleteNote(db: D1Database, noteId: number, userId: number) {
  const result = await db.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').bind(noteId, userId).run();
  return result.meta?.changes || 0;
}

// Expenses CRUD
export async function getExpenses(db: D1Database, userId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT * FROM expenses 
    WHERE user_id = ? AND expense_date >= ? AND expense_date <= ?
    ORDER BY expense_date DESC, created_at DESC
  `).bind(userId, startDate, endDate).all();
  return result.results;
}

export async function createExpense(db: D1Database, userId: number, amount: number, category: string, note: string, date: string, color: string) {
  const result = await db.prepare(
    'INSERT INTO expenses (user_id, amount, category, note, expense_date, color) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(userId, amount, category, note, date, color).run();
  return result.meta?.last_row_id;
}

export async function updateExpense(db: D1Database, expenseId: number, userId: number, amount: number, category: string, note: string, date: string, color: string) {
  const result = await db.prepare(`
    UPDATE expenses SET amount = ?, category = ?, note = ?, expense_date = ?, color = ?
    WHERE id = ? AND user_id = ?
  `).bind(amount, category, note, date, color, expenseId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteExpense(db: D1Database, expenseId: number, userId: number) {
  const result = await db.prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').bind(expenseId, userId).run();
  return result.meta?.changes || 0;
}

// Passwords CRUD
export async function getPasswords(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT * FROM passwords 
    WHERE user_id = ? 
    ORDER BY service_name ASC
  `).bind(userId).all();
  return result.results;
}

export async function getPasswordById(db: D1Database, passwordId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM passwords WHERE id = ? AND user_id = ?'
  ).bind(passwordId, userId).first();
}

export async function createPassword(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO passwords (user_id, service_name, service_id, email, password, category, color, website_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(userId, data.service_name, data.service_id || '', data.email || '', data.password, data.category || '', data.color || '#ffffff', data.website_url || '').run();
  return result.meta?.last_row_id;
}

export async function updatePassword(db: D1Database, passwordId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE passwords SET 
      service_name = ?, service_id = ?, email = ?, password = ?, category = ?, color = ?, website_url = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(data.service_name, data.service_id || '', data.email || '', data.password, data.category || '', data.color || '#ffffff', data.website_url || '', passwordId, userId).run();
  return result.meta?.changes || 0;
}

export async function deletePassword(db: D1Database, passwordId: number, userId: number) {
  const result = await db.prepare('DELETE FROM passwords WHERE id = ? AND user_id = ?').bind(passwordId, userId).run();
  return result.meta?.changes || 0;
}

// Tool Usage Tracking Helpers
export async function recordToolUsage(db: D1Database, userId: number, toolId: string) {
  await db.prepare(`
    INSERT INTO tool_usage (user_id, tool_id, use_count, last_used_at)
    VALUES (?, ?, 1, datetime('now'))
    ON CONFLICT(user_id, tool_id) DO UPDATE SET
      use_count = use_count + 1,
      last_used_at = datetime('now')
  `).bind(userId, toolId).run();
}

export function recordToolUsageBackground(context: any, db: D1Database, userId: number, toolId: string) {
  const task = recordToolUsage(db, userId, toolId).catch((err) => {
    console.error('Background tool usage tracking failed:', err);
  });
  const ctx = context?.locals?.runtime?.ctx || context?.runtime?.ctx;
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
  return task;
}

export async function getToolUsage(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT tool_id, use_count, last_used_at FROM tool_usage WHERE user_id = ?'
  ).bind(userId).all();
  return result.results;
}

// Cylinder Placements Helper methods
export async function getPlacements(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM cylinder_placements WHERE user_id = ? ORDER BY name ASC'
  ).bind(userId).all();
  return result.results;
}

export async function createPlacement(db: D1Database, userId: number, name: string, estimatedDays: number) {
  const result = await db.prepare(
    'INSERT INTO cylinder_placements (user_id, name, estimated_days) VALUES (?, ?, ?)'
  ).bind(userId, name, estimatedDays).run();
  return result.meta?.last_row_id;
}

export async function updatePlacement(db: D1Database, id: number, userId: number, name: string, estimatedDays: number) {
  const result = await db.prepare(
    'UPDATE cylinder_placements SET name = ?, estimated_days = ? WHERE id = ? AND user_id = ?'
  ).bind(name, estimatedDays, id, userId).run();
  return result.meta?.changes || 0;
}

export async function deletePlacement(db: D1Database, id: number, userId: number) {
  // Unset placement_id for cylinders pointing to it and bump updated_at
  await db.prepare(
    'UPDATE cylinders SET placement_id = NULL, updated_at = datetime(\'now\') WHERE placement_id = ? AND user_id = ?'
  ).bind(id, userId).run();
  const result = await db.prepare(
    'DELETE FROM cylinder_placements WHERE id = ? AND user_id = ?'
  ).bind(id, userId).run();
  return result.meta?.changes || 0;
}

// Individual Cylinder Helper methods
export async function getCylinders(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT c.*, p.name as placement_name 
    FROM cylinders c
    LEFT JOIN cylinder_placements p ON c.placement_id = p.id
    WHERE c.user_id = ?
    ORDER BY c.booking_date DESC, c.id DESC
  `).bind(userId).all();
  return result.results;
}

export async function createCylinder(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO cylinders 
      (user_id, provider, booking_number, booking_date, delivery_date, start_date, empty_date, price, subsidy, weight, status, placement_id, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId, data.provider, data.booking_number || '', data.booking_date,
    data.delivery_date || null, data.start_date || null, data.empty_date || null,
    data.price || 0, data.subsidy || 0, data.weight || 14.2, data.status || 'booked',
    data.placement_id || null, data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateCylinder(db: D1Database, id: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE cylinders SET
      provider = ?, booking_number = ?, booking_date = ?, delivery_date = ?, 
      start_date = ?, empty_date = ?, price = ?, subsidy = ?, 
      weight = ?, status = ?, placement_id = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(
    data.provider, data.booking_number || '', data.booking_date, data.delivery_date || null,
    data.start_date || null, data.empty_date || null, data.price || 0, data.subsidy || 0,
    data.weight || 14.2, data.status || 'booked', data.placement_id || null, data.notes || '',
    id, userId
  ).run();
  return result.meta?.changes || 0;
}

export async function connectCylinder(db: D1Database, id: number, placementId: number, userId: number, connectDate: string) {
  // 1. Find if there's any active cylinder on this placement, set it to empty
  await db.prepare(`
    UPDATE cylinders SET status = 'empty', empty_date = ?, updated_at = datetime('now')
    WHERE user_id = ? AND placement_id = ? AND status = 'active'
  `).bind(connectDate, userId, placementId).run();

  // 2. Mark this cylinder as active
  const result = await db.prepare(`
    UPDATE cylinders SET status = 'active', start_date = ?, placement_id = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(connectDate, placementId, id, userId).run();

  return result.meta?.changes || 0;
}

export async function deleteCylinder(db: D1Database, id: number, userId: number) {
  const result = await db.prepare('DELETE FROM cylinders WHERE id = ? AND user_id = ?').bind(id, userId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Newspaper Ledger Helper Methods
// ==========================================

export async function getNewspaperAccounts(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM newspaper_accounts WHERE user_id = ? ORDER BY id ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getNewspaperAccountById(db: D1Database, accountId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM newspaper_accounts WHERE id = ? AND user_id = ?'
  ).bind(accountId, userId).first();
}

export async function createNewspaperAccount(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO newspaper_accounts (user_id, name, rate_weekday, rate_sunday, active, start_date, end_date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.name,
    data.rate_weekday ?? 5.0,
    data.rate_sunday ?? 7.0,
    data.active ?? 1,
    data.start_date || null,
    data.end_date || null
  ).run();
  return result.meta?.last_row_id;
}

export async function updateNewspaperAccount(db: D1Database, accountId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE newspaper_accounts SET
      name = ?,
      rate_weekday = ?,
      rate_sunday = ?,
      active = ?,
      start_date = ?,
      end_date = ?
    WHERE id = ? AND user_id = ?
  `).bind(
    data.name,
    data.rate_weekday,
    data.rate_sunday,
    data.active,
    data.start_date || null,
    data.end_date || null,
    accountId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function deleteNewspaperAccount(db: D1Database, accountId: number, userId: number) {
  // Verify ownership first
  const account = await getNewspaperAccountById(db, accountId, userId);
  if (!account) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM newspaper_payments WHERE account_id = ?').bind(accountId),
    db.prepare('DELETE FROM newspaper_entries WHERE account_id = ?').bind(accountId),
    db.prepare('DELETE FROM newspaper_accounts WHERE id = ? AND user_id = ?').bind(accountId, userId),
  ]);
  return results[2]?.meta?.changes || 0;
}

export async function getNewspaperEntries(db: D1Database, accountId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT entry_date, status, note 
    FROM newspaper_entries 
    WHERE account_id = ? AND entry_date >= ? AND entry_date <= ?
    ORDER BY entry_date ASC
  `).bind(accountId, startDate, endDate).all();
  return result.results;
}

export async function getNewspaperEntriesForMonth(db: D1Database, userId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT e.account_id, e.entry_date, e.status, e.note
    FROM newspaper_entries e
    JOIN newspaper_accounts a ON e.account_id = a.id
    WHERE a.user_id = ? AND e.entry_date >= ? AND e.entry_date <= ?
    ORDER BY e.entry_date ASC
  `).bind(userId, startDate, endDate).all();
  return result.results;
}

export async function getNewspaperPaymentHistoryForMonth(db: D1Database, userId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT p.*, a.name as accountName
    FROM newspaper_payments p
    JOIN newspaper_accounts a ON p.account_id = a.id
    WHERE a.user_id = ? AND p.payment_date >= ? AND p.payment_date <= ?
    ORDER BY p.payment_date DESC, p.id DESC
  `).bind(userId, startDate, endDate).all();
  return result.results;
}

export async function upsertNewspaperEntry(db: D1Database, accountId: number, entryDate: string, status: string, note?: string | null) {
  const cleanNote = (note && note !== 'null' && note !== 'NULL' && note.trim() !== '') ? note.trim() : null;
  await db.prepare(`
    INSERT INTO newspaper_entries (account_id, entry_date, status, note)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(account_id, entry_date) DO UPDATE SET status = ?, note = ?
  `).bind(accountId, entryDate, status, cleanNote, status, cleanNote).run();
}

export async function bulkSetNewspaperStatus(db: D1Database, accountId: number, startDate: string, endDate: string, status: string, note?: string | null) {
  const cleanNote = (note && note !== 'null' && note !== 'NULL' && note.trim() !== '') ? note.trim() : null;
  
  const start = new Date(startDate + 'T00:00:00Z');
  const end = new Date(endDate + 'T00:00:00Z');
  const stmts: any[] = [];
  const current = new Date(start);
  
  while (current <= end) {
    const dateStr = current.toISOString().split('T')[0];
    stmts.push(db.prepare(`
      INSERT INTO newspaper_entries (account_id, entry_date, status, note)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(account_id, entry_date) DO UPDATE SET status = ?, note = ?
    `).bind(accountId, dateStr, status, cleanNote, status, cleanNote));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  for (let i = 0; i < stmts.length; i += 50) {
    const batch = stmts.slice(i, i + 50);
    await db.batch(batch);
  }
}

export async function getNewspaperPayments(db: D1Database, accountId: number) {
  const result = await db.prepare(
    'SELECT SUM(amount) as total_paid FROM newspaper_payments WHERE account_id = ?'
  ).bind(accountId).first();
  return (result as any)?.total_paid || 0;
}

export async function getNewspaperPaymentHistory(db: D1Database, accountId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT * FROM newspaper_payments 
    WHERE account_id = ? AND payment_date >= ? AND payment_date <= ?
    ORDER BY payment_date DESC, id DESC
  `).bind(accountId, startDate, endDate).all();
  return result.results;
}

export async function createNewspaperPayment(db: D1Database, accountId: number, amount: number, paymentDate: string, note?: string | null) {
  const cleanNote = (note && note !== 'null' && note !== 'NULL' && note.trim() !== '') ? note.trim() : null;
  const result = await db.prepare(`
    INSERT INTO newspaper_payments (account_id, amount, payment_date, note)
    VALUES (?, ?, ?, ?)
  `).bind(accountId, amount, paymentDate, cleanNote).run();
  return result.meta?.last_row_id;
}

export async function deleteNewspaperPayment(db: D1Database, paymentId: number, accountId: number) {
  const result = await db.prepare(
    'DELETE FROM newspaper_payments WHERE id = ? AND account_id = ?'
  ).bind(paymentId, accountId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Tuition Fee Tracker Helper Methods
// ==========================================

export async function getTuitionStudents(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM tuition_students WHERE user_id = ? ORDER BY active DESC, student_name ASC, id ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getTuitionStudentById(db: D1Database, studentId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM tuition_students WHERE id = ? AND user_id = ?'
  ).bind(studentId, userId).first();
}

export async function createTuitionStudent(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO tuition_students (user_id, student_name, subject, class_grade, phone, billing_model, fee_rate, due_day, start_date, active, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.student_name,
    data.subject || '',
    data.class_grade || '',
    data.phone || '',
    data.billing_model || 'monthly',
    data.fee_rate ?? 0,
    data.due_day ?? 5,
    data.start_date || null,
    data.active ?? 1,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateTuitionStudent(db: D1Database, studentId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE tuition_students SET
      student_name = ?, subject = ?, class_grade = ?, phone = ?,
      billing_model = ?, fee_rate = ?, due_day = ?, start_date = ?, active = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).bind(
    data.student_name,
    data.subject || '',
    data.class_grade || '',
    data.phone || '',
    data.billing_model || 'monthly',
    data.fee_rate ?? 0,
    data.due_day ?? 5,
    data.start_date || null,
    data.active ?? 1,
    data.notes || '',
    studentId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function deleteTuitionStudent(db: D1Database, studentId: number, userId: number) {
  const student = await getTuitionStudentById(db, studentId, userId);
  if (!student) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM tuition_payments WHERE student_id = ?').bind(studentId),
    db.prepare('DELETE FROM tuition_sessions WHERE student_id = ?').bind(studentId),
    db.prepare('DELETE FROM tuition_students WHERE id = ? AND user_id = ?').bind(studentId, userId),
  ]);
  return results[2]?.meta?.changes || 0;
}

export async function getTuitionSessionsForMonth(db: D1Database, userId: number, year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
  const result = await db.prepare(`
    SELECT s.*, st.student_name, st.subject
    FROM tuition_sessions s
    JOIN tuition_students st ON s.student_id = st.id
    WHERE st.user_id = ? AND s.session_date >= ? AND s.session_date <= ?
    ORDER BY s.session_date DESC, s.id DESC
  `).bind(userId, startDate, endDate).all();
  return result.results;
}

export async function createTuitionSession(db: D1Database, studentId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO tuition_sessions (student_id, session_date, hours, status, topic)
    VALUES (?, ?, ?, ?, ?)
  `).bind(studentId, data.session_date, data.hours ?? 1, data.status || 'attended', data.topic || '').run();
  return result.meta?.last_row_id;
}

export async function deleteTuitionSession(db: D1Database, sessionId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM tuition_sessions
    WHERE id = ? AND student_id IN (SELECT id FROM tuition_students WHERE user_id = ?)
  `).bind(sessionId, userId).run();
  return result.meta?.changes || 0;
}

export async function getTuitionPaymentsForMonth(db: D1Database, userId: number, feeMonth: string) {
  const result = await db.prepare(`
    SELECT p.*, st.student_name, st.subject
    FROM tuition_payments p
    JOIN tuition_students st ON p.student_id = st.id
    WHERE st.user_id = ? AND p.fee_month = ?
    ORDER BY p.payment_date DESC, p.id DESC
  `).bind(userId, feeMonth).all();
  return result.results;
}

export async function createTuitionPayment(db: D1Database, studentId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO tuition_payments (student_id, amount, payment_date, fee_month, payment_mode, receipt_no, note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    studentId,
    data.amount,
    data.payment_date,
    data.fee_month,
    data.payment_mode || 'UPI',
    data.receipt_no || '',
    data.note || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function deleteTuitionPayment(db: D1Database, paymentId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM tuition_payments
    WHERE id = ? AND student_id IN (SELECT id FROM tuition_students WHERE user_id = ?)
  `).bind(paymentId, userId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Rent Ledger Helper Methods
// ==========================================

export async function getRentProperties(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM rent_properties WHERE user_id = ? ORDER BY active DESC, property_name ASC, id ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getRentPropertyById(db: D1Database, propertyId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM rent_properties WHERE id = ? AND user_id = ?'
  ).bind(propertyId, userId).first();
}

export async function createRentProperty(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO rent_properties
      (user_id, role, property_name, party_name, phone, monthly_rent, security_deposit, due_day, agreement_start, agreement_end, notice_days, checklist_json, active, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.role || 'landlord',
    data.property_name,
    data.party_name || '',
    data.phone || '',
    data.monthly_rent ?? 0,
    data.security_deposit ?? 0,
    data.due_day ?? 5,
    data.agreement_start || null,
    data.agreement_end || null,
    data.notice_days ?? 30,
    data.checklist_json || '{}',
    data.active ?? 1,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateRentProperty(db: D1Database, propertyId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE rent_properties SET
      role = ?, property_name = ?, party_name = ?, phone = ?,
      monthly_rent = ?, security_deposit = ?, due_day = ?,
      agreement_start = ?, agreement_end = ?, notice_days = ?,
      active = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).bind(
    data.role || 'landlord',
    data.property_name,
    data.party_name || '',
    data.phone || '',
    data.monthly_rent ?? 0,
    data.security_deposit ?? 0,
    data.due_day ?? 5,
    data.agreement_start || null,
    data.agreement_end || null,
    data.notice_days ?? 30,
    data.active ?? 1,
    data.notes || '',
    propertyId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function updateRentChecklist(db: D1Database, propertyId: number, userId: number, checklistJson: string) {
  const result = await db.prepare(
    'UPDATE rent_properties SET checklist_json = ? WHERE id = ? AND user_id = ?'
  ).bind(checklistJson, propertyId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteRentProperty(db: D1Database, propertyId: number, userId: number) {
  const prop = await getRentPropertyById(db, propertyId, userId);
  if (!prop) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM rent_payments WHERE property_id = ?').bind(propertyId),
    db.prepare('DELETE FROM rent_charges WHERE property_id = ?').bind(propertyId),
    db.prepare('DELETE FROM rent_properties WHERE id = ? AND user_id = ?').bind(propertyId, userId),
  ]);
  return results[2]?.meta?.changes || 0;
}

export async function getRentChargesForMonth(db: D1Database, userId: number, rentMonth: string) {
  const result = await db.prepare(`
    SELECT c.*, p.property_name, p.party_name
    FROM rent_charges c
    JOIN rent_properties p ON c.property_id = p.id
    WHERE p.user_id = ? AND c.rent_month = ?
    ORDER BY c.charge_date DESC, c.id DESC
  `).bind(userId, rentMonth).all();
  return result.results;
}

export async function createRentCharge(db: D1Database, propertyId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO rent_charges (property_id, rent_month, charge_type, title, amount, charge_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    propertyId,
    data.rent_month,
    data.charge_type || 'utility',
    data.title,
    data.amount ?? 0,
    data.charge_date
  ).run();
  return result.meta?.last_row_id;
}

export async function deleteRentCharge(db: D1Database, chargeId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM rent_charges
    WHERE id = ? AND property_id IN (SELECT id FROM rent_properties WHERE user_id = ?)
  `).bind(chargeId, userId).run();
  return result.meta?.changes || 0;
}

export async function getRentPaymentsForMonth(db: D1Database, userId: number, rentMonth: string) {
  const result = await db.prepare(`
    SELECT r.*, p.property_name, p.party_name
    FROM rent_payments r
    JOIN rent_properties p ON r.property_id = p.id
    WHERE p.user_id = ? AND r.rent_month = ?
    ORDER BY r.payment_date DESC, r.id DESC
  `).bind(userId, rentMonth).all();
  return result.results;
}

export async function createRentPayment(db: D1Database, propertyId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO rent_payments (property_id, rent_month, amount, payment_date, payment_mode, receipt_no, note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    propertyId,
    data.rent_month,
    data.amount,
    data.payment_date,
    data.payment_mode || 'UPI',
    data.receipt_no || '',
    data.note || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function deleteRentPayment(db: D1Database, paymentId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM rent_payments
    WHERE id = ? AND property_id IN (SELECT id FROM rent_properties WHERE user_id = ?)
  `).bind(paymentId, userId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Subscription Tracker Helper Methods
// ==========================================

export async function getSubscriptions(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT * FROM subscriptions
    WHERE user_id = ?
    ORDER BY
      CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
      next_renewal ASC,
      id ASC
  `).bind(userId).all();
  return result.results;
}

export async function getSubscriptionById(db: D1Database, subId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM subscriptions WHERE id = ? AND user_id = ?'
  ).bind(subId, userId).first();
}

export async function createSubscription(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO subscriptions
      (user_id, name, category, amount, billing_cycle, next_renewal, remind_days, payment_method, auto_renew, status, manage_url, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.name,
    data.category || 'other',
    data.amount ?? 0,
    data.billing_cycle || 'monthly',
    data.next_renewal,
    data.remind_days ?? 3,
    data.payment_method || '',
    data.auto_renew ?? 1,
    data.status || 'active',
    data.manage_url || '',
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateSubscription(db: D1Database, subId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE subscriptions SET
      name = ?, category = ?, amount = ?, billing_cycle = ?,
      next_renewal = ?, remind_days = ?, payment_method = ?,
      auto_renew = ?, status = ?, manage_url = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).bind(
    data.name,
    data.category || 'other',
    data.amount ?? 0,
    data.billing_cycle || 'monthly',
    data.next_renewal,
    data.remind_days ?? 3,
    data.payment_method || '',
    data.auto_renew ?? 1,
    data.status || 'active',
    data.manage_url || '',
    data.notes || '',
    subId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function setSubscriptionStatus(db: D1Database, subId: number, userId: number, status: string) {
  const result = await db.prepare(
    'UPDATE subscriptions SET status = ? WHERE id = ? AND user_id = ?'
  ).bind(status, subId, userId).run();
  return result.meta?.changes || 0;
}

export async function renewSubscriptionRecord(
  db: D1Database,
  subId: number,
  userId: number,
  nextRenewal: string,
  paymentData: { amount: number; paid_date: string; payment_method: string; note: string }
) {
  const results = await db.batch([
    db.prepare(`
      INSERT INTO subscription_payments (subscription_id, amount, paid_date, payment_method, note)
      VALUES (?, ?, ?, ?, ?)
    `).bind(subId, paymentData.amount, paymentData.paid_date, paymentData.payment_method || '', paymentData.note || ''),
    db.prepare(`
      UPDATE subscriptions SET next_renewal = ?, status = 'active'
      WHERE id = ? AND user_id = ?
    `).bind(nextRenewal, subId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function deleteSubscription(db: D1Database, subId: number, userId: number) {
  const sub = await getSubscriptionById(db, subId, userId);
  if (!sub) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM subscription_payments WHERE subscription_id = ?').bind(subId),
    db.prepare('DELETE FROM subscriptions WHERE id = ? AND user_id = ?').bind(subId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function getSubscriptionPayments(db: D1Database, userId: number, limit = 25) {
  const result = await db.prepare(`
    SELECT p.*, s.name as subscription_name, s.category
    FROM subscription_payments p
    JOIN subscriptions s ON p.subscription_id = s.id
    WHERE s.user_id = ?
    ORDER BY p.paid_date DESC, p.id DESC
    LIMIT ?
  `).bind(userId, limit).all();
  return result.results;
}

export async function createSubscriptionPayment(db: D1Database, subId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO subscription_payments (subscription_id, amount, paid_date, payment_method, note)
    VALUES (?, ?, ?, ?, ?)
  `).bind(subId, data.amount, data.paid_date, data.payment_method || '', data.note || '').run();
  return result.meta?.last_row_id;
}

export async function deleteSubscriptionPayment(db: D1Database, paymentId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM subscription_payments
    WHERE id = ? AND subscription_id IN (SELECT id FROM subscriptions WHERE user_id = ?)
  `).bind(paymentId, userId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Habit Tracker Helper Methods
// ==========================================

export async function getHabits(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM habits WHERE user_id = ? ORDER BY active DESC, id ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getHabitById(db: D1Database, habitId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM habits WHERE id = ? AND user_id = ?'
  ).bind(habitId, userId).first();
}

export async function createHabit(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO habits (user_id, title, icon, color, frequency, target_per_week, reminder_time, active, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.title,
    data.icon || '⚡',
    data.color || '#06b6d4',
    data.frequency || 'daily',
    data.target_per_week ?? 7,
    data.reminder_time || '',
    data.active ?? 1,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateHabit(db: D1Database, habitId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE habits SET
      title = ?, icon = ?, color = ?, frequency = ?, target_per_week = ?,
      reminder_time = ?, active = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).bind(
    data.title,
    data.icon || '⚡',
    data.color || '#06b6d4',
    data.frequency || 'daily',
    data.target_per_week ?? 7,
    data.reminder_time || '',
    data.active ?? 1,
    data.notes || '',
    habitId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function deleteHabit(db: D1Database, habitId: number, userId: number) {
  const habit = await getHabitById(db, habitId, userId);
  if (!habit) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM habit_logs WHERE habit_id = ?').bind(habitId),
    db.prepare('DELETE FROM habits WHERE id = ? AND user_id = ?').bind(habitId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function getHabitLogsSince(db: D1Database, userId: number, sinceDate: string) {
  const result = await db.prepare(`
    SELECT l.*
    FROM habit_logs l
    JOIN habits h ON l.habit_id = h.id
    WHERE h.user_id = ? AND l.log_date >= ?
    ORDER BY l.log_date DESC
  `).bind(userId, sinceDate).all();
  return result.results;
}

export async function getHabitLogsForDate(db: D1Database, userId: number, logDate: string) {
  const result = await db.prepare(`
    SELECT l.habit_id, l.status
    FROM habit_logs l
    JOIN habits h ON l.habit_id = h.id
    WHERE h.user_id = ? AND l.log_date = ?
  `).bind(userId, logDate).all();
  return result.results;
}

export async function upsertHabitLog(db: D1Database, habitId: number, logDate: string, status: string, note: string) {
  const result = await db.prepare(`
    INSERT INTO habit_logs (habit_id, log_date, status, note)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(habit_id, log_date) DO UPDATE SET
      status = excluded.status,
      note = excluded.note
  `).bind(habitId, logDate, status, note).run();
  return result.meta?.last_row_id || 1;
}

export async function getHabitLogForDay(db: D1Database, habitId: number, logDate: string) {
  return await db.prepare(
    'SELECT * FROM habit_logs WHERE habit_id = ? AND log_date = ?'
  ).bind(habitId, logDate).first();
}

export async function deleteHabitLog(db: D1Database, habitId: number, logDate: string) {
  const result = await db.prepare(
    'DELETE FROM habit_logs WHERE habit_id = ? AND log_date = ?'
  ).bind(habitId, logDate).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Vehicle Service / Insurance / PUC Helpers
// ==========================================

export async function getVehicles(db: D1Database, userId: number) {
  const result = await db.prepare(
    'SELECT * FROM vehicles WHERE user_id = ? ORDER BY active DESC, name ASC, id ASC'
  ).bind(userId).all();
  return result.results;
}

export async function getVehicleById(db: D1Database, vehicleId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM vehicles WHERE id = ? AND user_id = ?'
  ).bind(vehicleId, userId).first();
}

export async function createVehicle(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO vehicles (
      user_id, name, vehicle_type, reg_number, fuel_type, current_km,
      service_interval_km, service_interval_days, next_service_km, next_service_date,
      insurance_provider, insurance_policy_no, insurance_expiry, puc_expiry, rc_expiry,
      active, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.name,
    data.vehicle_type || 'bike',
    data.reg_number || '',
    data.fuel_type || 'petrol',
    data.current_km ?? 0,
    data.service_interval_km ?? 3000,
    data.service_interval_days ?? 180,
    data.next_service_km ?? null,
    data.next_service_date || null,
    data.insurance_provider || '',
    data.insurance_policy_no || '',
    data.insurance_expiry || null,
    data.puc_expiry || null,
    data.rc_expiry || null,
    data.active ?? 1,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateVehicle(db: D1Database, vehicleId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE vehicles SET
      name = ?, vehicle_type = ?, reg_number = ?, fuel_type = ?, current_km = ?,
      service_interval_km = ?, service_interval_days = ?, next_service_km = ?, next_service_date = ?,
      insurance_provider = ?, insurance_policy_no = ?, insurance_expiry = ?, puc_expiry = ?, rc_expiry = ?,
      active = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(
    data.name,
    data.vehicle_type || 'bike',
    data.reg_number || '',
    data.fuel_type || 'petrol',
    data.current_km ?? 0,
    data.service_interval_km ?? 3000,
    data.service_interval_days ?? 180,
    data.next_service_km ?? null,
    data.next_service_date || null,
    data.insurance_provider || '',
    data.insurance_policy_no || '',
    data.insurance_expiry || null,
    data.puc_expiry || null,
    data.rc_expiry || null,
    data.active ?? 1,
    data.notes || '',
    vehicleId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function updateVehicleOdometer(db: D1Database, vehicleId: number, userId: number, currentKm: number) {
  const result = await db.prepare(
    'UPDATE vehicles SET current_km = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?'
  ).bind(currentKm, vehicleId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteVehicle(db: D1Database, vehicleId: number, userId: number) {
  const vehicle = await getVehicleById(db, vehicleId, userId);
  if (!vehicle) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM vehicle_services WHERE vehicle_id = ?').bind(vehicleId),
    db.prepare('DELETE FROM vehicles WHERE id = ? AND user_id = ?').bind(vehicleId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function getVehicleServices(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT s.*, v.name as vehicle_name, v.reg_number, v.vehicle_type
    FROM vehicle_services s
    JOIN vehicles v ON s.vehicle_id = v.id
    WHERE v.user_id = ?
    ORDER BY s.service_date DESC, s.id DESC
  `).bind(userId).all();
  return result.results;
}

export async function createVehicleService(db: D1Database, vehicleId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO vehicle_services (
      vehicle_id, service_type, service_date, odometer_km, cost, garage_name,
      next_due_km, next_due_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    vehicleId,
    data.service_type || 'regular',
    data.service_date,
    data.odometer_km ?? null,
    data.cost ?? 0,
    data.garage_name || '',
    data.next_due_km ?? null,
    data.next_due_date || null,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function deleteVehicleService(db: D1Database, serviceId: number, userId: number) {
  const result = await db.prepare(`
    DELETE FROM vehicle_services
    WHERE id = ? AND vehicle_id IN (SELECT id FROM vehicles WHERE user_id = ?)
  `).bind(serviceId, userId).run();
  return result.meta?.changes || 0;
}

// ==========================================
// Udhar & EMI Tracker Helper Methods
// ==========================================

export async function getUdharEntries(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT * FROM udhar_entries
    WHERE user_id = ?
    ORDER BY
      CASE status WHEN 'open' THEN 0 ELSE 1 END,
      COALESCE(due_date, '9999-12-31') ASC,
      id DESC
  `).bind(userId).all();
  return result.results;
}

export async function getUdharEntryById(db: D1Database, entryId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM udhar_entries WHERE id = ? AND user_id = ?'
  ).bind(entryId, userId).first();
}

export async function createUdharEntry(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO udhar_entries (user_id, direction, person_name, phone, principal, due_date, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.direction || 'lent',
    data.person_name,
    data.phone || '',
    data.principal ?? 0,
    data.due_date || null,
    data.status || 'open',
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateUdharEntry(db: D1Database, entryId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE udhar_entries SET
      direction = ?, person_name = ?, phone = ?, principal = ?,
      due_date = ?, status = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(
    data.direction || 'lent',
    data.person_name,
    data.phone || '',
    data.principal ?? 0,
    data.due_date || null,
    data.status || 'open',
    data.notes || '',
    entryId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function setUdharStatus(db: D1Database, entryId: number, userId: number, status: string) {
  const result = await db.prepare(
    'UPDATE udhar_entries SET status = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?'
  ).bind(status, entryId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteUdharEntry(db: D1Database, entryId: number, userId: number) {
  const existing = await getUdharEntryById(db, entryId, userId);
  if (!existing) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM udhar_payments WHERE entry_id = ?').bind(entryId),
    db.prepare('DELETE FROM udhar_entries WHERE id = ? AND user_id = ?').bind(entryId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function getUdharPayments(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT p.*, e.person_name, e.direction
    FROM udhar_payments p
    JOIN udhar_entries e ON p.entry_id = e.id
    WHERE e.user_id = ?
    ORDER BY p.payment_date DESC, p.id DESC
  `).bind(userId).all();
  return result.results;
}

export async function createUdharPayment(db: D1Database, entryId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO udhar_payments (entry_id, amount, payment_date, payment_mode, note)
    VALUES (?, ?, ?, ?, ?)
  `).bind(entryId, data.amount, data.payment_date, data.payment_mode || 'UPI', data.note || '').run();
  return result.meta?.last_row_id;
}

export async function getUdharPaidTotal(db: D1Database, entryId: number) {
  const row = await db.prepare(
    'SELECT COALESCE(SUM(amount), 0) as total FROM udhar_payments WHERE entry_id = ?'
  ).bind(entryId).first();
  return Number((row as any)?.total || 0);
}

export async function deleteUdharPayment(db: D1Database, paymentId: number, userId: number) {
  const existing = (await db.prepare(`
    SELECT p.entry_id
    FROM udhar_payments p
    JOIN udhar_entries e ON p.entry_id = e.id
    WHERE p.id = ? AND e.user_id = ?
  `).bind(paymentId, userId).first()) as any;
  if (!existing) return null;

  await db.prepare('DELETE FROM udhar_payments WHERE id = ?').bind(paymentId).run();
  return Number(existing.entry_id);
}

export async function getEmiLoans(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT * FROM emi_loans
    WHERE user_id = ?
    ORDER BY active DESC, due_day ASC, id DESC
  `).bind(userId).all();
  return result.results;
}

export async function getEmiLoanById(db: D1Database, loanId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM emi_loans WHERE id = ? AND user_id = ?'
  ).bind(loanId, userId).first();
}

export async function createEmiLoan(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO emi_loans (
      user_id, loan_name, lender, principal, interest_rate,
      emi_amount, total_months, paid_months, due_day, start_date, active, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.loan_name,
    data.lender || '',
    data.principal ?? 0,
    data.interest_rate ?? 0,
    data.emi_amount ?? 0,
    data.total_months ?? 12,
    data.paid_months ?? 0,
    data.due_day ?? 5,
    data.start_date || null,
    data.active ?? 1,
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateEmiLoan(db: D1Database, loanId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE emi_loans SET
      loan_name = ?, lender = ?, principal = ?, interest_rate = ?,
      emi_amount = ?, total_months = ?, paid_months = ?, due_day = ?,
      start_date = ?, active = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(
    data.loan_name,
    data.lender || '',
    data.principal ?? 0,
    data.interest_rate ?? 0,
    data.emi_amount ?? 0,
    data.total_months ?? 12,
    data.paid_months ?? 0,
    data.due_day ?? 5,
    data.start_date || null,
    data.active ?? 1,
    data.notes || '',
    loanId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function deleteEmiLoan(db: D1Database, loanId: number, userId: number) {
  const loan = await getEmiLoanById(db, loanId, userId);
  if (!loan) return 0;

  const results = await db.batch([
    db.prepare('DELETE FROM emi_payments WHERE loan_id = ?').bind(loanId),
    db.prepare('DELETE FROM emi_loans WHERE id = ? AND user_id = ?').bind(loanId, userId),
  ]);
  return results[1]?.meta?.changes || 0;
}

export async function getEmiPayments(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT p.*, l.loan_name, l.lender
    FROM emi_payments p
    JOIN emi_loans l ON p.loan_id = l.id
    WHERE l.user_id = ?
    ORDER BY p.paid_date DESC, p.id DESC
  `).bind(userId).all();
  return result.results;
}

export async function payEmiInstallment(
  db: D1Database,
  loanId: number,
  userId: number,
  nextPaidMonths: number,
  nextActive: number,
  paymentData: { amount: number; paid_date: string; installment_no: number; note: string }
) {
  const results = await db.batch([
    db.prepare(`
      INSERT INTO emi_payments (loan_id, amount, paid_date, installment_no, note)
      VALUES (?, ?, ?, ?, ?)
    `).bind(loanId, paymentData.amount, paymentData.paid_date, paymentData.installment_no, paymentData.note || ''),
    db.prepare(`
      UPDATE emi_loans SET paid_months = ?, active = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).bind(nextPaidMonths, nextActive, loanId, userId),
  ]);
  return results[0]?.meta?.last_row_id;
}

export async function deleteEmiPayment(db: D1Database, paymentId: number, userId: number) {
  const existing = (await db.prepare(`
    SELECT p.loan_id, l.paid_months, l.total_months
    FROM emi_payments p
    JOIN emi_loans l ON p.loan_id = l.id
    WHERE p.id = ? AND l.user_id = ?
  `).bind(paymentId, userId).first()) as any;
  if (!existing) return 0;

  const newPaid = Math.max(0, Number(existing.paid_months || 0) - 1);
  const newActive = newPaid < Number(existing.total_months || 1) ? 1 : 0;
  await db.batch([
    db.prepare('DELETE FROM emi_payments WHERE id = ?').bind(paymentId),
    db.prepare('UPDATE emi_loans SET paid_months = ?, active = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?')
      .bind(newPaid, newActive, existing.loan_id, userId),
  ]);
  return 1;
}

// ==========================================
// Warranty & Expiry Tracker Helper Methods
// ==========================================

export async function getWarrantyItems(db: D1Database, userId: number) {
  const result = await db.prepare(`
    SELECT * FROM warranty_items
    WHERE user_id = ?
    ORDER BY
      CASE WHEN status = 'active' THEN 0 ELSE 1 END ASC,
      expiry_date ASC,
      id DESC
  `).bind(userId).all();
  return result.results;
}

export async function getWarrantyItemById(db: D1Database, itemId: number, userId: number) {
  return await db.prepare(
    'SELECT * FROM warranty_items WHERE id = ? AND user_id = ?'
  ).bind(itemId, userId).first();
}

export async function createWarrantyItem(db: D1Database, userId: number, data: any) {
  const result = await db.prepare(`
    INSERT INTO warranty_items (
      user_id, item_name, category, brand, model_or_ref,
      purchase_date, expiry_date, purchase_price, seller,
      service_contact, remind_days, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    data.item_name,
    data.category || 'appliance',
    data.brand || '',
    data.model_or_ref || '',
    data.purchase_date || null,
    data.expiry_date,
    data.purchase_price ?? 0,
    data.seller || '',
    data.service_contact || '',
    data.remind_days ?? 30,
    data.status || 'active',
    data.notes || ''
  ).run();
  return result.meta?.last_row_id;
}

export async function updateWarrantyItem(db: D1Database, itemId: number, userId: number, data: any) {
  const result = await db.prepare(`
    UPDATE warranty_items SET
      item_name = ?, category = ?, brand = ?, model_or_ref = ?,
      purchase_date = ?, expiry_date = ?, purchase_price = ?, seller = ?,
      service_contact = ?, remind_days = ?, status = ?, notes = ?,
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(
    data.item_name,
    data.category || 'appliance',
    data.brand || '',
    data.model_or_ref || '',
    data.purchase_date || null,
    data.expiry_date,
    data.purchase_price ?? 0,
    data.seller || '',
    data.service_contact || '',
    data.remind_days ?? 30,
    data.status || 'active',
    data.notes || '',
    itemId,
    userId
  ).run();
  return result.meta?.changes || 0;
}

export async function setWarrantyStatus(db: D1Database, itemId: number, userId: number, status: string) {
  const result = await db.prepare(
    "UPDATE warranty_items SET status = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
  ).bind(status, itemId, userId).run();
  return result.meta?.changes || 0;
}

export async function renewWarrantyItem(
  db: D1Database,
  itemId: number,
  userId: number,
  newExpiryDate: string,
  newPurchaseDate?: string | null,
  noteAppend?: string
) {
  if (noteAppend) {
    const result = await db.prepare(`
      UPDATE warranty_items SET
        expiry_date = ?,
        purchase_date = COALESCE(?, purchase_date),
        status = 'active',
        notes = CASE WHEN trim(notes) = '' THEN ? ELSE notes || char(10) || ? END,
        updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).bind(newExpiryDate, newPurchaseDate || null, noteAppend, noteAppend, itemId, userId).run();
    return result.meta?.changes || 0;
  }

  const result = await db.prepare(`
    UPDATE warranty_items SET
      expiry_date = ?,
      purchase_date = COALESCE(?, purchase_date),
      status = 'active',
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).bind(newExpiryDate, newPurchaseDate || null, itemId, userId).run();
  return result.meta?.changes || 0;
}

export async function deleteWarrantyItem(db: D1Database, itemId: number, userId: number) {
  const result = await db.prepare(
    'DELETE FROM warranty_items WHERE id = ? AND user_id = ?'
  ).bind(itemId, userId).run();
  return result.meta?.changes || 0;
}



