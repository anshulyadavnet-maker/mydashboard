import type { APIRoute } from 'astro';
import { getDB, createNote, updateNote, deleteNote } from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getMonthColorForDate } from '../../lib/noteColors';

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const { action, id, title, content, tags } = data;
  const safeTitle = typeof title === 'string' ? title : '';
  const safeContent = typeof content === 'string' ? content : '';
  // Note color is always assigned automatically from the month (12 colors for 12 months)
  const autoMonthColor = getMonthColorForDate(new Date());
  const safeTags = Array.isArray(tags) ? tags.map(t => String(t)).filter(Boolean) : [];
  const noteId = parseInt(String(id || '0'), 10);

  const db = getDB(context);

  try {
    if (action === 'create') {
      if (!safeContent.trim()) {
        return jsonResponse({ success: false, message: 'Note content is required.' }, 400);
      }
      const createdId = await createNote(db, user.userId, safeTitle, safeContent, autoMonthColor, safeTags);
      return jsonResponse({ success: true, id: createdId, color: autoMonthColor });
    } else if (action === 'update') {
      if (!noteId || !safeContent.trim()) {
        return jsonResponse({ success: false, message: 'Note ID and content are required.' }, 400);
      }
      const changes = await updateNote(db, noteId, user.userId, safeTitle, safeContent, autoMonthColor, safeTags);
      if (!changes) return jsonResponse({ success: false, message: 'Note not found.' }, 404);
      return jsonResponse({ success: true, color: autoMonthColor });
    } else if (action === 'delete') {
      if (!noteId) {
        return jsonResponse({ success: false, message: 'Note ID is required.' }, 400);
      }
      const changes = await deleteNote(db, noteId, user.userId);
      if (!changes) return jsonResponse({ success: false, message: 'Note not found.' }, 404);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Notes API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process note request.' }, 500);
  }
};
