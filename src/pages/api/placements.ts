import type { APIRoute } from 'astro';
import { getDB, createPlacement, updatePlacement, deletePlacement } from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const { action, id, name, estimatedDays } = data;
  const placementId = parseInt(String(id || '0'), 10);
  const safeName = typeof name === 'string' ? name.trim() : '';
  const safeDays = parseInt(String(estimatedDays || '45'), 10) || 45;

  const db = getDB(context);

  try {
    if (action === 'create') {
      if (!safeName) return jsonResponse({ success: false, message: 'Connection name is required.' }, 400);
      const createdId = await createPlacement(db, user.userId, safeName, safeDays);
      return jsonResponse({ success: true, id: createdId });
    } else if (action === 'update') {
      if (!placementId || !safeName) {
        return jsonResponse({ success: false, message: 'Connection ID and name are required.' }, 400);
      }
      const changes = await updatePlacement(db, placementId, user.userId, safeName, safeDays);
      if (!changes) return jsonResponse({ success: false, message: 'Connection not found.' }, 404);
      return jsonResponse({ success: true });
    } else if (action === 'delete') {
      if (!placementId) return jsonResponse({ success: false, message: 'Connection ID is required.' }, 400);
      const changes = await deletePlacement(db, placementId, user.userId);
      if (!changes) return jsonResponse({ success: false, message: 'Connection not found.' }, 404);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Placements API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process connection request.' }, 500);
  }
};
