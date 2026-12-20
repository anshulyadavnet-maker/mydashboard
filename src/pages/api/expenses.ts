import type { APIRoute } from 'astro';
import { getDB, createExpense, updateExpense, deleteExpense } from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getWeekdayColorForDate } from '../../lib/expenseColors';

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const { action, id, amount, category, note, expense_date, date } = data;
  const expenseDate = typeof (expense_date || date) === 'string' ? (expense_date || date).trim() : '';
  const parsedAmount = parseFloat(String(amount));
  const safeCategory = typeof category === 'string' ? category.trim() : '';
  const safeNote = typeof note === 'string' ? note : '';
  // Expense color is always derived automatically from the weekday of expense_date (7 colors for 7 days)
  const autoDayColor = getWeekdayColorForDate(expenseDate);
  const expenseId = parseInt(String(id || '0'), 10);

  const db = getDB(context);

  try {
    if (action === 'create') {
      if (isNaN(parsedAmount) || parsedAmount < 0 || !safeCategory || !expenseDate) {
        return jsonResponse({ success: false, message: 'Valid amount, category, and date are required.' }, 400);
      }
      const createdId = await createExpense(db, user.userId, parsedAmount, safeCategory, safeNote, expenseDate, autoDayColor);
      return jsonResponse({ success: true, id: createdId, color: autoDayColor });
    } else if (action === 'update') {
      if (!expenseId || isNaN(parsedAmount) || parsedAmount < 0 || !safeCategory || !expenseDate) {
        return jsonResponse({ success: false, message: 'ID, valid amount, category, and date are required.' }, 400);
      }
      const changes = await updateExpense(db, expenseId, user.userId, parsedAmount, safeCategory, safeNote, expenseDate, autoDayColor);
      if (!changes) return jsonResponse({ success: false, message: 'Expense not found.' }, 404);
      return jsonResponse({ success: true, color: autoDayColor });
    } else if (action === 'delete') {
      if (!expenseId) {
        return jsonResponse({ success: false, message: 'Expense ID is required.' }, 400);
      }
      const changes = await deleteExpense(db, expenseId, user.userId);
      if (!changes) return jsonResponse({ success: false, message: 'Expense not found.' }, 404);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Expenses API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process expense request.' }, 500);
  }
};
