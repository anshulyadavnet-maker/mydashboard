import type { APIRoute } from 'astro';
import {
  getDB,
  getWarrantyItemById,
  createWarrantyItem,
  updateWarrantyItem,
  setWarrantyStatus,
  renewWarrantyItem,
  deleteWarrantyItem,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_CATEGORIES = ['appliance', 'electronics', 'amc', 'document', 'insurance', 'membership', 'other'];
const VALID_STATUSES = ['active', 'claimed', 'renewed', 'archived'];

function optionalDate(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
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
      case 'save_item': {
        const itemId = parseInt(String(data.id || '0'), 10);
        const itemName = typeof data.item_name === 'string' ? data.item_name.trim() : '';
        const category = VALID_CATEGORIES.includes(String(data.category)) ? String(data.category) : 'appliance';
        const brand = typeof data.brand === 'string' ? data.brand.trim() : '';
        const modelOrRef = typeof data.model_or_ref === 'string' ? data.model_or_ref.trim() : '';
        const purchaseDate = optionalDate(data.purchase_date);
        const expiryDate = optionalDate(data.expiry_date);
        const purchasePriceRaw = parseFloat(String(data.purchase_price ?? '0'));
        const purchasePrice = isNaN(purchasePriceRaw) || purchasePriceRaw < 0 ? 0 : purchasePriceRaw;
        const seller = typeof data.seller === 'string' ? data.seller.trim() : '';
        const serviceContact = typeof data.service_contact === 'string' ? data.service_contact.trim() : '';
        const remindDaysRaw = parseInt(String(data.remind_days ?? '30'), 10);
        const remindDays = isNaN(remindDaysRaw) || remindDaysRaw < 1 ? 30 : Math.min(365, remindDaysRaw);
        const status = VALID_STATUSES.includes(String(data.status)) ? String(data.status) : 'active';
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!itemName) {
          return jsonResponse({ success: false, message: 'Item / document name is required.' }, 400);
        }
        if (!expiryDate) {
          return jsonResponse({ success: false, message: 'Valid expiry date (YYYY-MM-DD) is required.' }, 400);
        }
        if (purchaseDate && expiryDate < purchaseDate) {
          return jsonResponse({ success: false, message: 'Expiry date cannot be before purchase date.' }, 400);
        }

        const payload = {
          item_name: itemName,
          category,
          brand,
          model_or_ref: modelOrRef,
          purchase_date: purchaseDate,
          expiry_date: expiryDate,
          purchase_price: purchasePrice,
          seller,
          service_contact: serviceContact,
          remind_days: remindDays,
          status,
          notes,
        };

        if (itemId > 0) {
          const changes = await updateWarrantyItem(db, itemId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Item not found.' }, 404);
          return jsonResponse({ success: true, id: itemId });
        }

        const createdId = await createWarrantyItem(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'set_status': {
        const itemId = parseInt(String(data.id || '0'), 10);
        const status = String(data.status || '');
        if (!itemId || !VALID_STATUSES.includes(status)) {
          return jsonResponse({ success: false, message: 'Valid item ID and status are required.' }, 400);
        }
        const changes = await setWarrantyStatus(db, itemId, user.userId, status);
        if (!changes) return jsonResponse({ success: false, message: 'Item not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'renew_item': {
        const itemId = parseInt(String(data.id || '0'), 10);
        const newExpiryDate = optionalDate(data.new_expiry_date);
        const renewNote = typeof data.note === 'string' ? data.note.trim() : '';
        const updateStart = data.update_purchase_date === true || data.update_purchase_date === '1';

        if (!itemId || !newExpiryDate) {
          return jsonResponse({ success: false, message: 'Item ID and valid new expiry date are required.' }, 400);
        }

        const existing = await getWarrantyItemById(db, itemId, user.userId);
        if (!existing) return jsonResponse({ success: false, message: 'Item not found.' }, 404);

        const today = getLocalDateString();
        const noteAppend = renewNote ? `[Renewed ${today}] ${renewNote}` : '';
        const changes = await renewWarrantyItem(
          db,
          itemId,
          user.userId,
          newExpiryDate,
          updateStart ? today : null,
          noteAppend || undefined
        );
        if (!changes) return jsonResponse({ success: false, message: 'Item not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'delete_item': {
        const itemId = parseInt(String(data.id || '0'), 10);
        if (!itemId) return jsonResponse({ success: false, message: 'Item ID is required.' }, 400);
        const changes = await deleteWarrantyItem(db, itemId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Item not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Warranty API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process warranty request.' }, 500);
  }
};
