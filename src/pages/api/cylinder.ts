import type { APIRoute } from 'astro';
import { getDB, createCylinder, updateCylinder, connectCylinder, deleteCylinder } from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const { action, id, provider, booking_number, booking_date, delivery_date, start_date, empty_date, price, subsidy, weight, status, placement_id, notes, placementId, connectDate, emptyDate } = data;
  const cylId = parseInt(String(id || '0'), 10);
  const db = getDB(context);

  try {
    if (action === 'create') {
      if (!provider || !booking_date) {
        return jsonResponse({ success: false, message: 'Provider and booking date are required.' }, 400);
      }
      if (delivery_date && booking_date && delivery_date < booking_date) {
        return jsonResponse({ success: false, message: 'Delivery date cannot be before booking date.' }, 400);
      }
      if (start_date && booking_date && start_date < booking_date) {
        return jsonResponse({ success: false, message: 'Connection date cannot be before booking date.' }, 400);
      }
      if (start_date && delivery_date && start_date < delivery_date) {
        return jsonResponse({ success: false, message: 'Connection date cannot be before delivery date.' }, 400);
      }
      if (empty_date && start_date && empty_date < start_date) {
        return jsonResponse({ success: false, message: 'Empty date cannot be before connection date.' }, 400);
      }

      const cylinderId = await createCylinder(db, user.userId, {
        provider,
        booking_number,
        booking_date,
        delivery_date,
        start_date,
        empty_date,
        price: parseFloat(String(price)) || 0,
        subsidy: parseFloat(String(subsidy)) || 0,
        weight: parseFloat(String(weight)) || 14.2,
        status,
        placement_id: placement_id ? parseInt(String(placement_id), 10) : null,
        notes,
      });
      return jsonResponse({ success: true, id: cylinderId });
    } else if (action === 'update') {
      if (!cylId || !provider || !booking_date) {
        return jsonResponse({ success: false, message: 'Cylinder ID, provider, and booking date are required.' }, 400);
      }
      if (delivery_date && booking_date && delivery_date < booking_date) {
        return jsonResponse({ success: false, message: 'Delivery date cannot be before booking date.' }, 400);
      }
      if (start_date && booking_date && start_date < booking_date) {
        return jsonResponse({ success: false, message: 'Connection date cannot be before booking date.' }, 400);
      }
      if (start_date && delivery_date && start_date < delivery_date) {
        return jsonResponse({ success: false, message: 'Connection date cannot be before delivery date.' }, 400);
      }
      if (empty_date && start_date && empty_date < start_date) {
        return jsonResponse({ success: false, message: 'Empty date cannot be before connection date.' }, 400);
      }

      const changes = await updateCylinder(db, cylId, user.userId, {
        provider,
        booking_number,
        booking_date,
        delivery_date,
        start_date,
        empty_date,
        price: parseFloat(String(price)) || 0,
        subsidy: parseFloat(String(subsidy)) || 0,
        weight: parseFloat(String(weight)) || 14.2,
        status,
        placement_id: placement_id ? parseInt(String(placement_id), 10) : null,
        notes,
      });
      if (!changes) return jsonResponse({ success: false, message: 'Cylinder not found.' }, 404);
      return jsonResponse({ success: true });
    } else if (action === 'connect') {
      if (!cylId || !placementId) {
        return jsonResponse({ success: false, message: 'Cylinder ID and placement ID are required.' }, 400);
      }
      const connDate = connectDate || new Date().toISOString().split('T')[0];

      const cylinder = await db.prepare('SELECT booking_date, delivery_date FROM cylinders WHERE id = ? AND user_id = ?').bind(cylId, user.userId).first<any>();
      if (!cylinder) {
        return jsonResponse({ success: false, message: 'Cylinder not found.' }, 404);
      }
      if (cylinder.booking_date && connDate < cylinder.booking_date) {
        return jsonResponse({ success: false, message: `Connection date cannot be before booking date (${cylinder.booking_date}).` }, 400);
      }
      if (cylinder.delivery_date && connDate < cylinder.delivery_date) {
        return jsonResponse({ success: false, message: `Connection date cannot be before delivery date (${cylinder.delivery_date}).` }, 400);
      }

      await connectCylinder(db, cylId, parseInt(String(placementId), 10), user.userId, connDate);
      return jsonResponse({ success: true });
    } else if (action === 'markEmpty') {
      if (!cylId) return jsonResponse({ success: false, message: 'Cylinder ID is required.' }, 400);
      const empDate = emptyDate || new Date().toISOString().split('T')[0];

      const cylinder = await db.prepare('SELECT booking_date, delivery_date, start_date FROM cylinders WHERE id = ? AND user_id = ?').bind(cylId, user.userId).first<any>();
      if (!cylinder) {
        return jsonResponse({ success: false, message: 'Cylinder not found.' }, 404);
      }
      if (cylinder.booking_date && empDate < cylinder.booking_date) {
        return jsonResponse({ success: false, message: `Empty date cannot be before booking date (${cylinder.booking_date}).` }, 400);
      }
      if (cylinder.delivery_date && empDate < cylinder.delivery_date) {
        return jsonResponse({ success: false, message: `Empty date cannot be before delivery date (${cylinder.delivery_date}).` }, 400);
      }
      if (cylinder.start_date && empDate < cylinder.start_date) {
        return jsonResponse({ success: false, message: `Empty date cannot be before connection date (${cylinder.start_date}).` }, 400);
      }

      await db.prepare(`
        UPDATE cylinders SET status = 'empty', empty_date = ?, updated_at = datetime('now')
        WHERE id = ? AND user_id = ?
      `).bind(empDate, cylId, user.userId).run();

      return jsonResponse({ success: true });
    } else if (action === 'delete') {
      if (!cylId) return jsonResponse({ success: false, message: 'Cylinder ID is required.' }, 400);
      const changes = await deleteCylinder(db, cylId, user.userId);
      if (!changes) return jsonResponse({ success: false, message: 'Cylinder not found.' }, 404);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Cylinder API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process cylinder request.' }, 500);
  }
};
