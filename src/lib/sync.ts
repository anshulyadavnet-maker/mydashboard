import type { D1Database } from '@cloudflare/workers-types';
import { getMonthColorForDate } from './noteColors';
import { getWeekdayColorForDate } from './expenseColors';

export const SUPPORTED_SYNC_TOOLS = [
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
] as const;

export type SyncTool = (typeof SUPPORTED_SYNC_TOOLS)[number];

export const UNSUPPORTED_SYNC_TOOLS = ['passwords'] as const;

export function isSupportedSyncTool(tool: string): tool is SyncTool {
  return (SUPPORTED_SYNC_TOOLS as readonly string[]).includes(tool);
}

function groupByParent<T extends Record<string, any>>(
  rows: T[],
  foreignKey: string,
  mapChild?: (row: T) => any
): Map<number, any[]> {
  const map = new Map<number, any[]>();
  for (const row of rows) {
    const parentId = Number(row[foreignKey]);
    let list = map.get(parentId);
    if (!list) {
      list = [];
      map.set(parentId, list);
    }
    list.push(mapChild ? mapChild(row) : row);
  }
  return map;
}

function parseJsonSafe(raw: unknown, fallback: Record<string, any> = {}): Record<string, any> {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function pickUpdatedAt(row: any): string | null {
  if (typeof row?.updated_at === 'string' && row.updated_at) return row.updated_at;
  if (typeof row?.created_at === 'string' && row.created_at) return row.created_at;
  return null;
}

function normalizeSinceFilter(sinceRaw?: string | null): string | null {
  if (!sinceRaw) return null;
  const trimmed = sinceRaw.trim();
  if (!trimmed) return null;
  // Normalize ISO timestamps like 2026-12-17T05:30:00Z to SQLite UTC format YYYY-MM-DD HH:MM:SS for comparison
  const d = new Date(trimmed.includes('T') || trimmed.endsWith('Z') ? trimmed : trimmed.replace(' ', 'T') + 'Z');
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function rowTimestampMatchesSince(updatedAt: string | null, sinceNormalized: string | null): boolean {
  if (!sinceNormalized) return true;
  if (!updatedAt) return true; // Keep rows without timestamps rather than silently dropping data
  const norm = normalizeSinceFilter(updatedAt);
  if (!norm) return true;
  return norm >= sinceNormalized;
}

export async function getSyncItems(
  db: D1Database,
  userId: number,
  tool: SyncTool,
  sinceRaw?: string | null
): Promise<any[]> {
  const sinceNorm = normalizeSinceFilter(sinceRaw);
  let items: any[] = [];

  switch (tool) {
    case 'notes': {
      const res = await db
        .prepare(
          `SELECT n.*, group_concat(t.tag) as tags_csv
           FROM notes n
           LEFT JOIN note_tags t ON n.id = t.note_id
           WHERE n.user_id = ?
           GROUP BY n.id
           ORDER BY COALESCE(n.updated_at, n.created_at) DESC, n.id DESC`
        )
        .bind(userId)
        .all();

      items = (res.results as any[]).map((r) => ({
        id: Number(r.id),
        user_id: Number(r.user_id),
        title: r.title ?? '',
        content: r.content ?? '',
        color: getMonthColorForDate(r.updated_at || r.created_at),
        tags: r.tags_csv
          ? String(r.tags_csv)
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
        created_at: r.created_at ?? null,
        updated_at: pickUpdatedAt(r),
      }));
      break;
    }

    case 'expenses': {
      const res = await db
        .prepare(
          `SELECT * FROM expenses
           WHERE user_id = ?
           ORDER BY expense_date DESC, id DESC`
        )
        .bind(userId)
        .all();

      items = (res.results as any[]).map((r) => ({
        id: Number(r.id),
        user_id: Number(r.user_id),
        amount: Number(r.amount ?? 0),
        category: r.category ?? '',
        note: r.note ?? '',
        expense_date: r.expense_date,
        color: getWeekdayColorForDate(r.expense_date),
        created_at: r.created_at ?? null,
        updated_at: pickUpdatedAt(r),
      }));
      break;
    }

    case 'habits': {
      const [habitsRes, logsRes] = await Promise.all([
        db
          .prepare('SELECT * FROM habits WHERE user_id = ? ORDER BY active DESC, id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT l.*
             FROM habit_logs l
             JOIN habits h ON l.habit_id = h.id
             WHERE h.user_id = ?
             ORDER BY l.log_date DESC, l.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const logsByHabit = groupByParent(logsRes.results as any[], 'habit_id', (l) => ({
        id: Number(l.id),
        habit_id: Number(l.habit_id),
        log_date: l.log_date,
        status: l.status || 'done',
        note: l.note ?? '',
        created_at: l.created_at ?? null,
        updated_at: pickUpdatedAt(l),
      }));

      items = (habitsRes.results as any[]).map((h) => ({
        id: Number(h.id),
        user_id: Number(h.user_id),
        title: h.title ?? '',
        icon: h.icon || '⚡',
        color: h.color || '#06b6d4',
        frequency: h.frequency || 'daily',
        target_per_week: Number(h.target_per_week ?? 7),
        reminder_time: h.reminder_time ?? '',
        active: Number(h.active ?? 1),
        notes: h.notes ?? '',
        created_at: h.created_at ?? null,
        updated_at: pickUpdatedAt(h),
        logs: logsByHabit.get(Number(h.id)) || [],
      }));
      break;
    }

    case 'cylinder': {
      const res = await db
        .prepare(
          `SELECT c.*, p.name as placement_name, p.estimated_days as placement_estimated_days
           FROM cylinders c
           LEFT JOIN cylinder_placements p ON c.placement_id = p.id AND p.user_id = c.user_id
           WHERE c.user_id = ?
           ORDER BY c.booking_date DESC, c.id DESC`
        )
        .bind(userId)
        .all();

      items = (res.results as any[]).map((c) => ({
        id: Number(c.id),
        user_id: Number(c.user_id),
        provider: c.provider ?? '',
        booking_number: c.booking_number ?? '',
        booking_date: c.booking_date,
        delivery_date: c.delivery_date ?? null,
        start_date: c.start_date ?? null,
        empty_date: c.empty_date ?? null,
        price: Number(c.price ?? 0),
        subsidy: Number(c.subsidy ?? 0),
        weight: Number(c.weight ?? 14.2),
        status: c.status || 'booked',
        placement_id: c.placement_id !== null && c.placement_id !== undefined ? Number(c.placement_id) : null,
        placement_name: c.placement_name ?? null,
        placement_estimated_days:
          c.placement_estimated_days !== null && c.placement_estimated_days !== undefined
            ? Number(c.placement_estimated_days)
            : null,
        notes: c.notes ?? '',
        created_at: c.created_at ?? null,
        updated_at: pickUpdatedAt(c),
      }));
      break;
    }

    case 'milk': {
      const [accRes, entRes, payRes] = await Promise.all([
        db
          .prepare(
            `SELECT a.*, s.name as milksupplier_name, c.name as category_name
             FROM milk_accounts a
             JOIN milk_suppliers s ON a.milksupplier_id = s.id
             JOIN milk_categories c ON a.category_id = c.id
             WHERE a.user_id = ?
             ORDER BY a.year DESC, a.month DESC, a.id DESC`
          )
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT e.*
             FROM milk_entries e
             JOIN milk_accounts a ON e.account_id = a.id
             WHERE a.user_id = ?
             ORDER BY e.entry_date ASC`
          )
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT p.*
             FROM milk_payments p
             JOIN milk_accounts a ON p.account_id = a.id
             WHERE a.user_id = ?
             ORDER BY p.payment_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const entriesByAcc = groupByParent(entRes.results as any[], 'account_id', (e) => ({
        id: Number(e.id),
        account_id: Number(e.account_id),
        entry_date: e.entry_date,
        quantity: Number(e.quantity ?? 0),
        entry_type: e.entry_type || 'auto',
        note: e.note ?? null,
        updated_at: pickUpdatedAt(e),
      }));

      const paymentsByAcc = groupByParent(payRes.results as any[], 'account_id', (p) => ({
        id: Number(p.id),
        account_id: Number(p.account_id),
        amount: Number(p.amount ?? 0),
        payment_date: p.payment_date,
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      items = (accRes.results as any[]).map((a) => ({
        id: Number(a.id),
        user_id: Number(a.user_id),
        milksupplier_id: Number(a.milksupplier_id),
        milksupplier_name: a.milksupplier_name ?? '',
        category_id: Number(a.category_id),
        category_name: a.category_name ?? '',
        rate: Number(a.rate ?? 0),
        autogen_quantity: Number(a.autogen_quantity ?? 0),
        autogen_daily: Number(a.autogen_daily ?? 0),
        autogen_time: a.autogen_time ?? '07:30',
        year: Number(a.year),
        month: Number(a.month),
        start_date: a.start_date ?? null,
        end_date: a.end_date ?? null,
        active: Number(a.active ?? 1),
        updated_at: pickUpdatedAt(a),
        entries: entriesByAcc.get(Number(a.id)) || [],
        payments: paymentsByAcc.get(Number(a.id)) || [],
      }));
      break;
    }

    case 'newspaper': {
      const [accRes, entRes, payRes] = await Promise.all([
        db
          .prepare('SELECT * FROM newspaper_accounts WHERE user_id = ? ORDER BY id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT e.*
             FROM newspaper_entries e
             JOIN newspaper_accounts a ON e.account_id = a.id
             WHERE a.user_id = ?
             ORDER BY e.entry_date ASC`
          )
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT p.*
             FROM newspaper_payments p
             JOIN newspaper_accounts a ON p.account_id = a.id
             WHERE a.user_id = ?
             ORDER BY p.payment_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const entriesByAcc = groupByParent(entRes.results as any[], 'account_id', (e) => ({
        id: Number(e.id),
        account_id: Number(e.account_id),
        entry_date: e.entry_date,
        status: e.status || 'delivered',
        note: e.note ?? null,
        updated_at: pickUpdatedAt(e),
      }));

      const paymentsByAcc = groupByParent(payRes.results as any[], 'account_id', (p) => ({
        id: Number(p.id),
        account_id: Number(p.account_id),
        amount: Number(p.amount ?? 0),
        payment_date: p.payment_date,
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      items = (accRes.results as any[]).map((a) => ({
        id: Number(a.id),
        user_id: Number(a.user_id),
        name: a.name ?? '',
        rate_weekday: Number(a.rate_weekday ?? 5),
        rate_sunday: Number(a.rate_sunday ?? 7),
        active: Number(a.active ?? 1),
        start_date: a.start_date ?? null,
        end_date: a.end_date ?? null,
        created_at: a.created_at ?? null,
        updated_at: pickUpdatedAt(a),
        entries: entriesByAcc.get(Number(a.id)) || [],
        payments: paymentsByAcc.get(Number(a.id)) || [],
      }));
      break;
    }

    case 'tuition': {
      const [studentsRes, sessionsRes, paymentsRes] = await Promise.all([
        db
          .prepare('SELECT * FROM tuition_students WHERE user_id = ? ORDER BY active DESC, student_name ASC, id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT s.*
             FROM tuition_sessions s
             JOIN tuition_students st ON s.student_id = st.id
             WHERE st.user_id = ?
             ORDER BY s.session_date DESC, s.id DESC`
          )
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT p.*
             FROM tuition_payments p
             JOIN tuition_students st ON p.student_id = st.id
             WHERE st.user_id = ?
             ORDER BY p.payment_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const sessionsByStudent = groupByParent(sessionsRes.results as any[], 'student_id', (s) => ({
        id: Number(s.id),
        student_id: Number(s.student_id),
        session_date: s.session_date,
        hours: Number(s.hours ?? 1),
        status: s.status || 'attended',
        topic: s.topic ?? '',
        created_at: s.created_at ?? null,
        updated_at: pickUpdatedAt(s),
      }));

      const paymentsByStudent = groupByParent(paymentsRes.results as any[], 'student_id', (p) => ({
        id: Number(p.id),
        student_id: Number(p.student_id),
        amount: Number(p.amount ?? 0),
        payment_date: p.payment_date,
        fee_month: p.fee_month,
        payment_mode: p.payment_mode || 'UPI',
        receipt_no: p.receipt_no ?? '',
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      items = (studentsRes.results as any[]).map((st) => ({
        id: Number(st.id),
        user_id: Number(st.user_id),
        student_name: st.student_name ?? '',
        subject: st.subject ?? '',
        class_grade: st.class_grade ?? '',
        phone: st.phone ?? '',
        billing_model: st.billing_model || 'monthly',
        fee_rate: Number(st.fee_rate ?? 0),
        due_day: Number(st.due_day ?? 5),
        start_date: st.start_date ?? null,
        active: Number(st.active ?? 1),
        notes: st.notes ?? '',
        created_at: st.created_at ?? null,
        updated_at: pickUpdatedAt(st),
        sessions: sessionsByStudent.get(Number(st.id)) || [],
        payments: paymentsByStudent.get(Number(st.id)) || [],
      }));
      break;
    }

    case 'rent': {
      const [propsRes, chargesRes, paymentsRes] = await Promise.all([
        db
          .prepare('SELECT * FROM rent_properties WHERE user_id = ? ORDER BY active DESC, property_name ASC, id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT c.*
             FROM rent_charges c
             JOIN rent_properties p ON c.property_id = p.id
             WHERE p.user_id = ?
             ORDER BY c.charge_date DESC, c.id DESC`
          )
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT r.*
             FROM rent_payments r
             JOIN rent_properties p ON r.property_id = p.id
             WHERE p.user_id = ?
             ORDER BY r.payment_date DESC, r.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const chargesByProp = groupByParent(chargesRes.results as any[], 'property_id', (c) => ({
        id: Number(c.id),
        property_id: Number(c.property_id),
        rent_month: c.rent_month,
        charge_type: c.charge_type || 'utility',
        title: c.title ?? '',
        amount: Number(c.amount ?? 0),
        charge_date: c.charge_date,
        created_at: c.created_at ?? null,
        updated_at: pickUpdatedAt(c),
      }));

      const paymentsByProp = groupByParent(paymentsRes.results as any[], 'property_id', (r) => ({
        id: Number(r.id),
        property_id: Number(r.property_id),
        rent_month: r.rent_month,
        amount: Number(r.amount ?? 0),
        payment_date: r.payment_date,
        payment_mode: r.payment_mode || 'UPI',
        receipt_no: r.receipt_no ?? '',
        note: r.note ?? '',
        created_at: r.created_at ?? null,
        updated_at: pickUpdatedAt(r),
      }));

      items = (propsRes.results as any[]).map((p) => ({
        id: Number(p.id),
        user_id: Number(p.user_id),
        role: p.role || 'landlord',
        property_name: p.property_name ?? '',
        party_name: p.party_name ?? '',
        phone: p.phone ?? '',
        monthly_rent: Number(p.monthly_rent ?? 0),
        security_deposit: Number(p.security_deposit ?? 0),
        due_day: Number(p.due_day ?? 5),
        agreement_start: p.agreement_start ?? null,
        agreement_end: p.agreement_end ?? null,
        notice_days: Number(p.notice_days ?? 30),
        checklist_json: p.checklist_json ?? '{}',
        checklist: parseJsonSafe(p.checklist_json, {}),
        active: Number(p.active ?? 1),
        notes: p.notes ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
        charges: chargesByProp.get(Number(p.id)) || [],
        payments: paymentsByProp.get(Number(p.id)) || [],
      }));
      break;
    }

    case 'subscriptions': {
      const [subsRes, payRes] = await Promise.all([
        db
          .prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY next_renewal ASC, id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT p.*
             FROM subscription_payments p
             JOIN subscriptions s ON p.subscription_id = s.id
             WHERE s.user_id = ?
             ORDER BY p.paid_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const paysBySub = groupByParent(payRes.results as any[], 'subscription_id', (p) => ({
        id: Number(p.id),
        subscription_id: Number(p.subscription_id),
        amount: Number(p.amount ?? 0),
        paid_date: p.paid_date,
        payment_method: p.payment_method ?? '',
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      items = (subsRes.results as any[]).map((s) => ({
        id: Number(s.id),
        user_id: Number(s.user_id),
        name: s.name ?? '',
        category: s.category || 'other',
        amount: Number(s.amount ?? 0),
        billing_cycle: s.billing_cycle || 'monthly',
        next_renewal: s.next_renewal,
        remind_days: Number(s.remind_days ?? 3),
        payment_method: s.payment_method ?? '',
        auto_renew: Number(s.auto_renew ?? 1),
        status: s.status || 'active',
        manage_url: s.manage_url ?? '',
        notes: s.notes ?? '',
        created_at: s.created_at ?? null,
        updated_at: pickUpdatedAt(s),
        payments: paysBySub.get(Number(s.id)) || [],
      }));
      break;
    }

    case 'vehicles': {
      const [vehiclesRes, servicesRes] = await Promise.all([
        db
          .prepare('SELECT * FROM vehicles WHERE user_id = ? ORDER BY active DESC, name ASC, id ASC')
          .bind(userId)
          .all(),
        db
          .prepare(
            `SELECT s.*
             FROM vehicle_services s
             JOIN vehicles v ON s.vehicle_id = v.id
             WHERE v.user_id = ?
             ORDER BY s.service_date DESC, s.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const servicesByVehicle = groupByParent(servicesRes.results as any[], 'vehicle_id', (s) => ({
        id: Number(s.id),
        vehicle_id: Number(s.vehicle_id),
        service_type: s.service_type || 'regular',
        service_date: s.service_date,
        odometer_km: s.odometer_km !== null && s.odometer_km !== undefined ? Number(s.odometer_km) : null,
        cost: Number(s.cost ?? 0),
        garage_name: s.garage_name ?? '',
        next_due_km: s.next_due_km !== null && s.next_due_km !== undefined ? Number(s.next_due_km) : null,
        next_due_date: s.next_due_date ?? null,
        notes: s.notes ?? '',
        created_at: s.created_at ?? null,
        updated_at: pickUpdatedAt(s),
      }));

      items = (vehiclesRes.results as any[]).map((v) => ({
        id: Number(v.id),
        user_id: Number(v.user_id),
        name: v.name ?? '',
        vehicle_type: v.vehicle_type || 'bike',
        reg_number: v.reg_number ?? '',
        fuel_type: v.fuel_type || 'petrol',
        current_km: Number(v.current_km ?? 0),
        service_interval_km: Number(v.service_interval_km ?? 3000),
        service_interval_days: Number(v.service_interval_days ?? 180),
        next_service_km: v.next_service_km !== null && v.next_service_km !== undefined ? Number(v.next_service_km) : null,
        next_service_date: v.next_service_date ?? null,
        insurance_provider: v.insurance_provider ?? '',
        insurance_policy_no: v.insurance_policy_no ?? '',
        insurance_expiry: v.insurance_expiry ?? null,
        puc_expiry: v.puc_expiry ?? null,
        rc_expiry: v.rc_expiry ?? null,
        active: Number(v.active ?? 1),
        notes: v.notes ?? '',
        created_at: v.created_at ?? null,
        updated_at: pickUpdatedAt(v),
        services: servicesByVehicle.get(Number(v.id)) || [],
      }));
      break;
    }

    case 'udhar': {
      const [udharRes, udharPayRes, emiRes, emiPayRes] = await Promise.all([
        db.prepare('SELECT * FROM udhar_entries WHERE user_id = ? ORDER BY id DESC').bind(userId).all(),
        db
          .prepare(
            `SELECT p.* FROM udhar_payments p
             JOIN udhar_entries e ON p.entry_id = e.id
             WHERE e.user_id = ?
             ORDER BY p.payment_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
        db.prepare('SELECT * FROM emi_loans WHERE user_id = ? ORDER BY id DESC').bind(userId).all(),
        db
          .prepare(
            `SELECT p.* FROM emi_payments p
             JOIN emi_loans l ON p.loan_id = l.id
             WHERE l.user_id = ?
             ORDER BY p.paid_date DESC, p.id DESC`
          )
          .bind(userId)
          .all(),
      ]);

      const udharPayMap = groupByParent(udharPayRes.results as any[], 'entry_id', (p) => ({
        id: Number(p.id),
        entry_id: Number(p.entry_id),
        amount: Number(p.amount ?? 0),
        payment_date: p.payment_date,
        payment_mode: p.payment_mode || 'UPI',
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      const emiPayMap = groupByParent(emiPayRes.results as any[], 'loan_id', (p) => ({
        id: Number(p.id),
        loan_id: Number(p.loan_id),
        amount: Number(p.amount ?? 0),
        paid_date: p.paid_date,
        installment_no: p.installment_no !== null && p.installment_no !== undefined ? Number(p.installment_no) : null,
        note: p.note ?? '',
        created_at: p.created_at ?? null,
        updated_at: pickUpdatedAt(p),
      }));

      const udharItems = (udharRes.results as any[]).map((e) => ({
        id: Number(e.id),
        user_id: Number(e.user_id),
        record_type: 'udhar',
        direction: e.direction || 'lent',
        person_name: e.person_name ?? '',
        phone: e.phone ?? '',
        principal: Number(e.principal ?? 0),
        due_date: e.due_date ?? null,
        status: e.status || 'open',
        notes: e.notes ?? '',
        created_at: e.created_at ?? null,
        updated_at: pickUpdatedAt(e),
        payments: udharPayMap.get(Number(e.id)) || [],
      }));

      const emiItems = (emiRes.results as any[]).map((l) => ({
        id: Number(l.id),
        user_id: Number(l.user_id),
        record_type: 'emi',
        loan_name: l.loan_name ?? '',
        lender: l.lender ?? '',
        principal: Number(l.principal ?? 0),
        interest_rate: Number(l.interest_rate ?? 0),
        emi_amount: Number(l.emi_amount ?? 0),
        total_months: Number(l.total_months ?? 12),
        paid_months: Number(l.paid_months ?? 0),
        due_day: Number(l.due_day ?? 5),
        start_date: l.start_date ?? null,
        active: Number(l.active ?? 1),
        notes: l.notes ?? '',
        created_at: l.created_at ?? null,
        updated_at: pickUpdatedAt(l),
        payments: emiPayMap.get(Number(l.id)) || [],
      }));

      items = [...udharItems, ...emiItems];
      break;
    }

    case 'warranty': {
      const res = await db
        .prepare('SELECT * FROM warranty_items WHERE user_id = ? ORDER BY expiry_date ASC, id DESC')
        .bind(userId)
        .all();

      items = (res.results as any[]).map((w) => ({
        id: Number(w.id),
        user_id: Number(w.user_id),
        item_name: w.item_name ?? '',
        category: w.category || 'appliance',
        brand: w.brand ?? '',
        model_or_ref: w.model_or_ref ?? '',
        purchase_date: w.purchase_date ?? null,
        expiry_date: w.expiry_date,
        purchase_price: Number(w.purchase_price ?? 0),
        seller: w.seller ?? '',
        service_contact: w.service_contact ?? '',
        remind_days: Number(w.remind_days ?? 30),
        status: w.status || 'active',
        notes: w.notes ?? '',
        created_at: w.created_at ?? null,
        updated_at: pickUpdatedAt(w),
      }));
      break;
    }
  }

  if (sinceNorm) {
    items = items.filter((item) => rowTimestampMatchesSince(item.updated_at ?? item.created_at ?? null, sinceNorm));
  }

  return items;
}
