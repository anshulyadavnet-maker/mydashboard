import type { APIRoute } from 'astro';
import { getDB, getPasswordById, createPassword, updatePassword, deletePassword } from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';

export const GET: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const url = new URL(request.url);
  const passwordId = parseInt(url.searchParams.get('id') || '0', 10);
  if (!passwordId) {
    return jsonResponse({ success: false, message: 'Password ID is required.' }, 400);
  }

  try {
    const db = getDB(context);
    const item = await getPasswordById(db, passwordId, user.userId);
    if (!item) {
      return jsonResponse({ success: false, message: 'Password entry not found.' }, 404);
    }
    return jsonResponse({ success: true, item });
  } catch (err) {
    console.error('Passwords GET error:', err);
    return jsonResponse({ success: false, message: 'Unable to load password entry.' }, 500);
  }
};

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const { action, id, service_name, service_id, email, password, category, color, website_url } = data;
  const passwordId = parseInt(String(id || '0'), 10);
  const safeService = typeof service_name === 'string' ? service_name.trim() : '';
  const safePassword = typeof password === 'string' ? password : '';

  const details = {
    service_name: safeService,
    service_id: typeof service_id === 'string' ? service_id : '',
    email: typeof email === 'string' ? email : '',
    password: safePassword,
    category: typeof category === 'string' ? category : '',
    color: typeof color === 'string' && color ? color : '#ffffff',
    website_url: typeof website_url === 'string' ? website_url : '',
  };

  const db = getDB(context);

  try {
    if (action === 'create') {
      if (!safeService || !safePassword) {
        return jsonResponse({ success: false, message: 'Service name and password are required.' }, 400);
      }
      const createdId = await createPassword(db, user.userId, details);
      return jsonResponse({ success: true, id: createdId });
    } else if (action === 'update') {
      if (!passwordId || !safeService || !safePassword) {
        return jsonResponse({ success: false, message: 'ID, service name, and password are required.' }, 400);
      }
      const changes = await updatePassword(db, passwordId, user.userId, details);
      if (!changes) return jsonResponse({ success: false, message: 'Password entry not found.' }, 404);
      return jsonResponse({ success: true });
    } else if (action === 'delete') {
      if (!passwordId) {
        return jsonResponse({ success: false, message: 'Password ID is required.' }, 400);
      }
      const changes = await deletePassword(db, passwordId, user.userId);
      if (!changes) return jsonResponse({ success: false, message: 'Password entry not found.' }, 404);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Passwords POST error:', err);
    return jsonResponse({ success: false, message: 'Unable to process password request.' }, 500);
  }
};
