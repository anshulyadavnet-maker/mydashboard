import type { APIRoute } from 'astro';
import {
  getDB,
  getRentPropertyById,
  createRentProperty,
  updateRentProperty,
  updateRentChecklist,
  deleteRentProperty,
  createRentCharge,
  deleteRentCharge,
  createRentPayment,
  deleteRentPayment,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_ROLES = ['landlord', 'tenant'];
const VALID_CHARGE_TYPES = ['utility', 'maintenance', 'repair', 'deduction'];
const VALID_PAYMENT_MODES = ['UPI', 'Cash', 'Bank', 'Cheque'];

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
      case 'save_property': {
        const propertyId = parseInt(String(data.id || '0'), 10);
        const role = VALID_ROLES.includes(String(data.role)) ? String(data.role) : 'landlord';
        const propertyName = typeof data.property_name === 'string' ? data.property_name.trim() : '';
        const partyName = typeof data.party_name === 'string' ? data.party_name.trim() : '';
        const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
        const monthlyRent = parseFloat(String(data.monthly_rent ?? '0'));
        const securityDeposit = parseFloat(String(data.security_deposit ?? '0'));
        const dueDayRaw = parseInt(String(data.due_day ?? '5'), 10);
        const dueDay = isNaN(dueDayRaw) ? 5 : Math.min(28, Math.max(1, dueDayRaw));
        const agreementStart = typeof data.agreement_start === 'string' && data.agreement_start ? data.agreement_start : null;
        const agreementEnd = typeof data.agreement_end === 'string' && data.agreement_end ? data.agreement_end : null;
        const noticeRaw = parseInt(String(data.notice_days ?? '30'), 10);
        const noticeDays = isNaN(noticeRaw) || noticeRaw < 0 ? 30 : noticeRaw;
        const active = data.active === false || data.active === '0' || data.active === 0 ? 0 : 1;
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!propertyName) {
          return jsonResponse({ success: false, message: 'Property / Unit name is required.' }, 400);
        }
        if (isNaN(monthlyRent) || monthlyRent < 0) {
          return jsonResponse({ success: false, message: 'Monthly rent must be a valid non-negative number.' }, 400);
        }
        if (isNaN(securityDeposit) || securityDeposit < 0) {
          return jsonResponse({ success: false, message: 'Security deposit must be a valid non-negative number.' }, 400);
        }
        if (agreementStart && agreementEnd && agreementEnd < agreementStart) {
          return jsonResponse({ success: false, message: 'Agreement end date cannot be before start date.' }, 400);
        }

        const payload = {
          role,
          property_name: propertyName,
          party_name: partyName,
          phone,
          monthly_rent: monthlyRent,
          security_deposit: securityDeposit,
          due_day: dueDay,
          agreement_start: agreementStart,
          agreement_end: agreementEnd,
          notice_days: noticeDays,
          active,
          notes,
        };

        if (propertyId > 0) {
          const changes = await updateRentProperty(db, propertyId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Property record not found.' }, 404);
          return jsonResponse({ success: true });
        }

        const createdId = await createRentProperty(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'save_checklist': {
        const propertyId = parseInt(String(data.id || '0'), 10);
        if (!propertyId) return jsonResponse({ success: false, message: 'Property ID is required.' }, 400);
        const checklist = data.checklist && typeof data.checklist === 'object' ? data.checklist : {};
        const safeChecklist: Record<string, boolean> = {};
        for (const key of ['agreement_signed', 'kyc_verified', 'police_verified', 'deposit_receipt', 'meter_reading', 'keys_handed']) {
          safeChecklist[key] = Boolean(checklist[key]);
        }
        const changes = await updateRentChecklist(db, propertyId, user.userId, JSON.stringify(safeChecklist));
        if (!changes) return jsonResponse({ success: false, message: 'Property record not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'delete_property': {
        const propertyId = parseInt(String(data.id || '0'), 10);
        if (!propertyId) return jsonResponse({ success: false, message: 'Property ID is required.' }, 400);
        const changes = await deleteRentProperty(db, propertyId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Property record not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_charge': {
        const propertyId = parseInt(String(data.property_id || '0'), 10);
        const chargeType = VALID_CHARGE_TYPES.includes(String(data.charge_type)) ? String(data.charge_type) : 'utility';
        const title = typeof data.title === 'string' ? data.title.trim() : '';
        const amount = parseFloat(String(data.amount ?? '0'));
        const chargeDate = typeof data.charge_date === 'string' && data.charge_date ? data.charge_date : getLocalDateString();
        const rentMonth = typeof data.rent_month === 'string' && /^\d{4}-\d{2}$/.test(data.rent_month)
          ? data.rent_month
          : chargeDate.slice(0, 7);

        if (!propertyId || !title || isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Property, description, and a positive amount are required.' }, 400);
        }

        const prop = await getRentPropertyById(db, propertyId, user.userId);
        if (!prop) return jsonResponse({ success: false, message: 'Property record not found.' }, 404);

        const chargeId = await createRentCharge(db, propertyId, {
          rent_month: rentMonth,
          charge_type: chargeType,
          title,
          amount,
          charge_date: chargeDate,
        });
        return jsonResponse({ success: true, id: chargeId });
      }

      case 'delete_charge': {
        const chargeId = parseInt(String(data.id || '0'), 10);
        if (!chargeId) return jsonResponse({ success: false, message: 'Charge ID is required.' }, 400);
        const changes = await deleteRentCharge(db, chargeId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Charge entry not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_payment': {
        const propertyId = parseInt(String(data.property_id || '0'), 10);
        const amount = parseFloat(String(data.amount ?? '0'));
        const paymentDate = typeof data.payment_date === 'string' && data.payment_date ? data.payment_date : getLocalDateString();
        const rentMonth = typeof data.rent_month === 'string' && /^\d{4}-\d{2}$/.test(data.rent_month)
          ? data.rent_month
          : paymentDate.slice(0, 7);
        const paymentMode = VALID_PAYMENT_MODES.includes(String(data.payment_mode)) ? String(data.payment_mode) : 'UPI';
        const receiptNo = typeof data.receipt_no === 'string' ? data.receipt_no.trim() : '';
        const note = typeof data.note === 'string' ? data.note.trim() : '';

        if (!propertyId || isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Property and a positive payment amount are required.' }, 400);
        }

        const prop = await getRentPropertyById(db, propertyId, user.userId);
        if (!prop) return jsonResponse({ success: false, message: 'Property record not found.' }, 404);

        const paymentId = await createRentPayment(db, propertyId, {
          rent_month: rentMonth,
          amount,
          payment_date: paymentDate,
          payment_mode: paymentMode,
          receipt_no: receiptNo,
          note,
        });
        return jsonResponse({ success: true, id: paymentId });
      }

      case 'delete_payment': {
        const paymentId = parseInt(String(data.id || '0'), 10);
        if (!paymentId) return jsonResponse({ success: false, message: 'Receipt ID is required.' }, 400);
        const changes = await deleteRentPayment(db, paymentId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Receipt not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Rent API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process rent request.' }, 500);
  }
};
