import type { APIRoute } from 'astro';
import {
  getDB,
  getHabitById,
  createHabit,
  updateHabit,
  deleteHabit,
  getHabitLogForDay,
  upsertHabitLog,
  deleteHabitLog,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_FREQS = ['daily', 'weekly', 'flexible'];
const VALID_LOG_STATUSES = ['done', 'skipped'];

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isSafeHexColor(val: unknown): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return '#06b6d4';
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
      case 'save_habit': {
        const habitId = parseInt(String(data.id || '0'), 10);
        const title = typeof data.title === 'string' ? data.title.trim() : '';
        const icon = typeof data.icon === 'string' && data.icon.trim() ? data.icon.trim().slice(0, 8) : '⚡';
        const color = isSafeHexColor(data.color);
        const frequency = VALID_FREQS.includes(String(data.frequency)) ? String(data.frequency) : 'daily';
        const defaultTarget = frequency === 'daily' ? 7 : 3;
        const targetRaw = parseInt(String(data.target_per_week ?? defaultTarget), 10);
        const targetPerWeek = isNaN(targetRaw) ? defaultTarget : Math.min(7, Math.max(1, targetRaw));
        const reminderTime = typeof data.reminder_time === 'string' ? data.reminder_time.trim().slice(0, 10) : '';
        const active = data.active === false || data.active === '0' || data.active === 0 ? 0 : 1;
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!title) {
          return jsonResponse({ success: false, message: 'Habit title is required.' }, 400);
        }

        const payload = {
          title,
          icon,
          color,
          frequency,
          target_per_week: frequency === 'daily' ? 7 : targetPerWeek,
          reminder_time: reminderTime,
          active,
          notes,
        };

        if (habitId > 0) {
          const changes = await updateHabit(db, habitId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Habit not found.' }, 404);
          return jsonResponse({ success: true });
        }

        const createdId = await createHabit(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'delete_habit': {
        const habitId = parseInt(String(data.id || '0'), 10);
        if (!habitId) return jsonResponse({ success: false, message: 'Habit ID is required.' }, 400);
        const changes = await deleteHabit(db, habitId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Habit not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'toggle_log': {
        const habitId = parseInt(String(data.habit_id || '0'), 10);
        const logDate = isValidIsoDate(data.log_date) ? data.log_date : getLocalDateString();
        const desiredStatus = VALID_LOG_STATUSES.includes(String(data.status)) ? String(data.status) : 'done';
        const note = typeof data.note === 'string' ? data.note.trim() : '';

        if (!habitId) {
          return jsonResponse({ success: false, message: 'Habit ID is required.' }, 400);
        }

        const habit = await getHabitById(db, habitId, user.userId);
        if (!habit) return jsonResponse({ success: false, message: 'Habit not found.' }, 404);

        const existing = (await getHabitLogForDay(db, habitId, logDate)) as any;
        if (existing && existing.status === desiredStatus && data.mode !== 'set') {
          await deleteHabitLog(db, habitId, logDate);
          return jsonResponse({ success: true, status: 'none' });
        }

        await upsertHabitLog(db, habitId, logDate, desiredStatus, note);
        return jsonResponse({ success: true, status: desiredStatus });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Habits API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process habit request.' }, 500);
  }
};
