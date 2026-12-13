import type { APIRoute } from 'astro';
import {
  getDB,
  getSubscriptionById,
  createSubscription,
  updateSubscription,
  setSubscriptionStatus,
  renewSubscriptionRecord,
  deleteSubscription,
  createSubscriptionPayment,
  deleteSubscriptionPayment,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_CATEGORIES = ['streaming', 'music', 'fitness', 'saas', 'domain', 'utility', 'other'];
const VALID_CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly'];
const VALID_STATUSES = ['active', 'paused', 'cancelled'];

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function sanitizeUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function advanceRenewalDate(dateStr: string, cycle: string): string {
  const base = isValidIsoDate(dateStr) ? dateStr : getLocalDateString();
  const [yStr, mStr, dStr] = base.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const d = parseInt(dStr, 10);

  if (cycle === 'weekly') {
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  }

  let addMonths = 1;
  if (cycle === 'quarterly') addMonths = 3;
  else if (cycle === 'yearly') addMonths = 12;

  const targetMonthIndex = m - 1 + addMonths;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = (targetMonthIndex % 12) + 1;
  const maxDayInTarget = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const safeDay = Math.min(d, maxDayInTarget);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const action = String(data.action || '');
  const db = getDB(context);

  try {
    switch (action) {
      case 'save_subscription': {
        const subId = parseInt(String(data.id || '0'), 10);
        const name = typeof data.name === 'string' ? data.name.trim() : '';
        const category = VALID_CATEGORIES.includes(String(data.category)) ? String(data.category) : 'other';
        const amount = parseFloat(String(data.amount ?? '0'));
        const billingCycle = VALID_CYCLES.includes(String(data.billing_cycle)) ? String(data.billing_cycle) : 'monthly';
        const nextRenewal = typeof data.next_renewal === 'string' && isValidIsoDate(data.next_renewal)
          ? data.next_renewal
          : '';
        const remindRaw = parseInt(String(data.remind_days ?? '3'), 10);
        const remindDays = isNaN(remindRaw) ? 3 : Math.min(60, Math.max(0, remindRaw));
        const paymentMethod = typeof data.payment_method === 'string' ? data.payment_method.trim() : '';
        const autoRenew = data.auto_renew === false || data.auto_renew === '0' || data.auto_renew === 0 ? 0 : 1;
        const status = VALID_STATUSES.includes(String(data.status)) ? String(data.status) : 'active';
        const manageUrl = sanitizeUrl(data.manage_url);
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!name) {
          return jsonResponse({ success: false, message: 'Subscription name is required.' }, 400);
        }
        if (isNaN(amount) || amount < 0) {
          return jsonResponse({ success: false, message: 'Amount must be a valid non-negative number.' }, 400);
        }
        if (!nextRenewal) {
          return jsonResponse({ success: false, message: 'Next renewal date is required.' }, 400);
        }
        if (typeof data.manage_url === 'string' && data.manage_url.trim() && !manageUrl) {
          return jsonResponse({ success: false, message: 'Manage URL must start with http:// or https://' }, 400);
        }

        const payload = {
          name,
          category,
          amount,
          billing_cycle: billingCycle,
          next_renewal: nextRenewal,
          remind_days: remindDays,
          payment_method: paymentMethod,
          auto_renew: autoRenew,
          status,
          manage_url: manageUrl,
          notes,
        };

        if (subId > 0) {
          const changes = await updateSubscription(db, subId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);
          return jsonResponse({ success: true });
        }

        const createdId = await createSubscription(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'set_status': {
        const subId = parseInt(String(data.id || '0'), 10);
        const status = VALID_STATUSES.includes(String(data.status)) ? String(data.status) : '';
        if (!subId || !status) {
          return jsonResponse({ success: false, message: 'Subscription ID and valid status are required.' }, 400);
        }
        const changes = await setSubscriptionStatus(db, subId, user.userId, status);
        if (!changes) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'renew_subscription': {
        const subId = parseInt(String(data.id || '0'), 10);
        if (!subId) return jsonResponse({ success: false, message: 'Subscription ID is required.' }, 400);

        const sub = (await getSubscriptionById(db, subId, user.userId)) as any;
        if (!sub) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);

        const paidDate = typeof data.paid_date === 'string' && isValidIsoDate(data.paid_date)
          ? data.paid_date
          : getLocalDateString();
        const amount = data.amount !== undefined ? parseFloat(String(data.amount)) : Number(sub.amount || 0);
        if (isNaN(amount) || amount < 0) {
          return jsonResponse({ success: false, message: 'Amount must be non-negative.' }, 400);
        }

        const nextRenewal = typeof data.next_renewal === 'string' && isValidIsoDate(data.next_renewal)
          ? data.next_renewal
          : advanceRenewalDate(String(sub.next_renewal || paidDate), String(sub.billing_cycle || 'monthly'));

        const paymentMethod = typeof data.payment_method === 'string'
          ? data.payment_method.trim()
          : String(sub.payment_method || '');
        const note = typeof data.note === 'string' ? data.note.trim() : 'Cycle renewal';

        const changes = await renewSubscriptionRecord(db, subId, user.userId, nextRenewal, {
          amount,
          paid_date: paidDate,
          payment_method: paymentMethod,
          note,
        });
        if (!changes) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);
        return jsonResponse({ success: true, next_renewal: nextRenewal });
      }

      case 'delete_subscription': {
        const subId = parseInt(String(data.id || '0'), 10);
        if (!subId) return jsonResponse({ success: false, message: 'Subscription ID is required.' }, 400);
        const changes = await deleteSubscription(db, subId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_payment': {
        const subId = parseInt(String(data.subscription_id || '0'), 10);
        const amount = parseFloat(String(data.amount ?? '0'));
        const paidDate = typeof data.paid_date === 'string' && isValidIsoDate(data.paid_date)
          ? data.paid_date
          : getLocalDateString();
        const paymentMethod = typeof data.payment_method === 'string' ? data.payment_method.trim() : '';
        const note = typeof data.note === 'string' ? data.note.trim() : '';

        if (!subId || isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Subscription and positive amount are required.' }, 400);
        }

        const sub = await getSubscriptionById(db, subId, user.userId);
        if (!sub) return jsonResponse({ success: false, message: 'Subscription not found.' }, 404);

        const paymentId = await createSubscriptionPayment(db, subId, {
          amount,
          paid_date: paidDate,
          payment_method: paymentMethod,
          note,
        });
        return jsonResponse({ success: true, id: paymentId });
      }

      case 'delete_payment': {
        const paymentId = parseInt(String(data.id || '0'), 10);
        if (!paymentId) return jsonResponse({ success: false, message: 'Payment ID is required.' }, 400);
        const changes = await deleteSubscriptionPayment(db, paymentId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Payment log not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Subscriptions API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process subscription request.' }, 500);
  }
};
