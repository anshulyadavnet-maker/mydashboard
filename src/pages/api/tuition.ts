import type { APIRoute } from 'astro';
import {
  getDB,
  getTuitionStudentById,
  createTuitionStudent,
  updateTuitionStudent,
  deleteTuitionStudent,
  createTuitionSession,
  deleteTuitionSession,
  createTuitionPayment,
  deleteTuitionPayment,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_MODELS = ['monthly', 'per_class', 'hourly'];
const VALID_SESSION_STATUS = ['attended', 'missed', 'cancelled'];
const VALID_PAYMENT_MODES = ['UPI', 'Cash', 'Bank', 'Card'];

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
      case 'save_student': {
        const studentId = parseInt(String(data.id || '0'), 10);
        const studentName = typeof data.student_name === 'string' ? data.student_name.trim() : '';
        const subject = typeof data.subject === 'string' ? data.subject.trim() : '';
        const classGrade = typeof data.class_grade === 'string' ? data.class_grade.trim() : '';
        const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
        const billingModel = VALID_MODELS.includes(String(data.billing_model)) ? String(data.billing_model) : 'monthly';
        const feeRate = parseFloat(String(data.fee_rate ?? '0'));
        const dueDayRaw = parseInt(String(data.due_day ?? '5'), 10);
        const dueDay = isNaN(dueDayRaw) ? 5 : Math.min(28, Math.max(1, dueDayRaw));
        const startDate = typeof data.start_date === 'string' && data.start_date ? data.start_date : null;
        const active = data.active === false || data.active === '0' || data.active === 0 ? 0 : 1;
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!studentName) {
          return jsonResponse({ success: false, message: 'Student / Class name is required.' }, 400);
        }
        if (isNaN(feeRate) || feeRate < 0) {
          return jsonResponse({ success: false, message: 'Fee rate must be a valid non-negative number.' }, 400);
        }

        const payload = {
          student_name: studentName,
          subject,
          class_grade: classGrade,
          phone,
          billing_model: billingModel,
          fee_rate: feeRate,
          due_day: dueDay,
          start_date: startDate,
          active,
          notes,
        };

        if (studentId > 0) {
          const changes = await updateTuitionStudent(db, studentId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Student record not found.' }, 404);
          return jsonResponse({ success: true });
        }

        const createdId = await createTuitionStudent(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'delete_student': {
        const studentId = parseInt(String(data.id || '0'), 10);
        if (!studentId) return jsonResponse({ success: false, message: 'Student ID is required.' }, 400);
        const changes = await deleteTuitionStudent(db, studentId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Student record not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'log_session': {
        const studentId = parseInt(String(data.student_id || '0'), 10);
        const sessionDate = typeof data.session_date === 'string' && data.session_date ? data.session_date : getLocalDateString();
        const hours = parseFloat(String(data.hours ?? '1'));
        const status = VALID_SESSION_STATUS.includes(String(data.status)) ? String(data.status) : 'attended';
        const topic = typeof data.topic === 'string' ? data.topic.trim() : '';

        if (!studentId) return jsonResponse({ success: false, message: 'Student selection is required.' }, 400);
        if (isNaN(hours) || hours <= 0 || hours > 24) {
          return jsonResponse({ success: false, message: 'Hours must be between 0 and 24.' }, 400);
        }

        const student = await getTuitionStudentById(db, studentId, user.userId);
        if (!student) return jsonResponse({ success: false, message: 'Student record not found.' }, 404);

        const sessionId = await createTuitionSession(db, studentId, {
          session_date: sessionDate,
          hours,
          status,
          topic,
        });
        return jsonResponse({ success: true, id: sessionId });
      }

      case 'delete_session': {
        const sessionId = parseInt(String(data.id || '0'), 10);
        if (!sessionId) return jsonResponse({ success: false, message: 'Session ID is required.' }, 400);
        const changes = await deleteTuitionSession(db, sessionId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Class log not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_payment': {
        const studentId = parseInt(String(data.student_id || '0'), 10);
        const amount = parseFloat(String(data.amount ?? '0'));
        const paymentDate = typeof data.payment_date === 'string' && data.payment_date ? data.payment_date : getLocalDateString();
        const feeMonth = typeof data.fee_month === 'string' && /^\d{4}-\d{2}$/.test(data.fee_month)
          ? data.fee_month
          : paymentDate.slice(0, 7);
        const paymentMode = VALID_PAYMENT_MODES.includes(String(data.payment_mode)) ? String(data.payment_mode) : 'UPI';
        const receiptNo = typeof data.receipt_no === 'string' ? data.receipt_no.trim() : '';
        const note = typeof data.note === 'string' ? data.note.trim() : '';

        if (!studentId || isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Student and a positive payment amount are required.' }, 400);
        }

        const student = await getTuitionStudentById(db, studentId, user.userId);
        if (!student) return jsonResponse({ success: false, message: 'Student record not found.' }, 404);

        const paymentId = await createTuitionPayment(db, studentId, {
          amount,
          payment_date: paymentDate,
          fee_month: feeMonth,
          payment_mode: paymentMode,
          receipt_no: receiptNo,
          note,
        });
        return jsonResponse({ success: true, id: paymentId });
      }

      case 'delete_payment': {
        const paymentId = parseInt(String(data.id || '0'), 10);
        if (!paymentId) return jsonResponse({ success: false, message: 'Receipt ID is required.' }, 400);
        const changes = await deleteTuitionPayment(db, paymentId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Receipt not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Tuition API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process tuition request.' }, 500);
  }
};
