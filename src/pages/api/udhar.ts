import type { APIRoute } from 'astro';
import {
  getDB,
  getUdharEntryById,
  createUdharEntry,
  updateUdharEntry,
  setUdharStatus,
  deleteUdharEntry,
  createUdharPayment,
  getUdharPaidTotal,
  deleteUdharPayment,
  getEmiLoanById,
  createEmiLoan,
  updateEmiLoan,
  deleteEmiLoan,
  payEmiInstallment,
  deleteEmiPayment,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_DIRECTIONS = ['lent', 'borrowed'];
const VALID_STATUSES = ['open', 'settled'];
const VALID_MODES = ['UPI', 'Cash', 'Bank', 'Card'];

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
      // ─── Udhar / Len-Den ───
      case 'save_udhar': {
        const entryId = parseInt(String(data.id || '0'), 10);
        const direction = VALID_DIRECTIONS.includes(String(data.direction)) ? String(data.direction) : 'lent';
        const personName = typeof data.person_name === 'string' ? data.person_name.trim() : '';
        const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
        const principal = parseFloat(String(data.principal ?? '0'));
        const dueDate = optionalDate(data.due_date);
        const status = VALID_STATUSES.includes(String(data.status)) ? String(data.status) : 'open';
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!personName) return jsonResponse({ success: false, message: 'Person name is required.' }, 400);
        if (isNaN(principal) || principal <= 0) {
          return jsonResponse({ success: false, message: 'Amount must be a positive number.' }, 400);
        }

        const payload = { direction, person_name: personName, phone, principal, due_date: dueDate, status, notes };

        if (entryId > 0) {
          const changes = await updateUdharEntry(db, entryId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Udhar entry not found.' }, 404);
          return jsonResponse({ success: true, id: entryId });
        }

        const createdId = await createUdharEntry(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'set_udhar_status': {
        const entryId = parseInt(String(data.id || '0'), 10);
        const status = VALID_STATUSES.includes(String(data.status)) ? String(data.status) : '';
        if (!entryId || !status) return jsonResponse({ success: false, message: 'Entry ID and valid status are required.' }, 400);
        const changes = await setUdharStatus(db, entryId, user.userId, status);
        if (!changes) return jsonResponse({ success: false, message: 'Udhar entry not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'delete_udhar': {
        const entryId = parseInt(String(data.id || '0'), 10);
        if (!entryId) return jsonResponse({ success: false, message: 'Entry ID is required.' }, 400);
        const changes = await deleteUdharEntry(db, entryId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Udhar entry not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_udhar_payment': {
        const entryId = parseInt(String(data.entry_id || '0'), 10);
        const amount = parseFloat(String(data.amount ?? '0'));
        const paymentDate = optionalDate(data.payment_date) || getLocalDateString();
        const paymentMode = VALID_MODES.includes(String(data.payment_mode)) ? String(data.payment_mode) : 'UPI';
        const note = typeof data.note === 'string' ? data.note.trim() : '';

        if (!entryId || isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Entry and positive payment amount are required.' }, 400);
        }

        const entry = (await getUdharEntryById(db, entryId, user.userId)) as any;
        if (!entry) return jsonResponse({ success: false, message: 'Udhar entry not found.' }, 404);

        const paymentId = await createUdharPayment(db, entryId, {
          amount,
          payment_date: paymentDate,
          payment_mode: paymentMode,
          note,
        });

        const totalPaid = await getUdharPaidTotal(db, entryId);
        if (totalPaid >= Number(entry.principal || 0)) {
          await setUdharStatus(db, entryId, user.userId, 'settled');
        }

        return jsonResponse({ success: true, id: paymentId, total_paid: totalPaid });
      }

      case 'delete_udhar_payment': {
        const paymentId = parseInt(String(data.id || '0'), 10);
        if (!paymentId) return jsonResponse({ success: false, message: 'Payment ID is required.' }, 400);
        const entryId = await deleteUdharPayment(db, paymentId, user.userId);
        if (!entryId) return jsonResponse({ success: false, message: 'Repayment not found.' }, 404);

        const entry = (await getUdharEntryById(db, entryId, user.userId)) as any;
        if (entry && entry.status === 'settled') {
          const totalPaid = await getUdharPaidTotal(db, entryId);
          if (totalPaid < Number(entry.principal || 0)) {
            await setUdharStatus(db, entryId, user.userId, 'open');
          }
        }
        return jsonResponse({ success: true });
      }

      // ─── EMI Loans ───
      case 'save_emi': {
        const loanId = parseInt(String(data.id || '0'), 10);
        const loanName = typeof data.loan_name === 'string' ? data.loan_name.trim() : '';
        const lender = typeof data.lender === 'string' ? data.lender.trim() : '';
        const principal = parseFloat(String(data.principal ?? '0'));
        const interestRate = parseFloat(String(data.interest_rate ?? '0'));
        const emiAmount = parseFloat(String(data.emi_amount ?? '0'));
        const totalMonths = parseInt(String(data.total_months ?? '12'), 10);
        const paidMonthsRaw = parseInt(String(data.paid_months ?? '0'), 10);
        const dueDayRaw = parseInt(String(data.due_day ?? '5'), 10);
        const startDate = optionalDate(data.start_date);
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!loanName) return jsonResponse({ success: false, message: 'Loan / EMI name is required.' }, 400);
        if (isNaN(emiAmount) || emiAmount <= 0) {
          return jsonResponse({ success: false, message: 'Monthly EMI amount must be positive.' }, 400);
        }
        if (isNaN(totalMonths) || totalMonths < 1 || totalMonths > 600) {
          return jsonResponse({ success: false, message: 'Total tenure must be between 1 and 600 months.' }, 400);
        }

        const paidMonths = isNaN(paidMonthsRaw) ? 0 : Math.min(totalMonths, Math.max(0, paidMonthsRaw));
        const dueDay = isNaN(dueDayRaw) ? 5 : Math.min(28, Math.max(1, dueDayRaw));
        const active = data.active === false || data.active === '0' || data.active === 0 || paidMonths >= totalMonths ? 0 : 1;

        const payload = {
          loan_name: loanName,
          lender,
          principal: isNaN(principal) || principal < 0 ? 0 : principal,
          interest_rate: isNaN(interestRate) || interestRate < 0 ? 0 : interestRate,
          emi_amount: emiAmount,
          total_months: totalMonths,
          paid_months: paidMonths,
          due_day: dueDay,
          start_date: startDate,
          active,
          notes,
        };

        if (loanId > 0) {
          const changes = await updateEmiLoan(db, loanId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'EMI loan not found.' }, 404);
          return jsonResponse({ success: true, id: loanId });
        }

        const createdId = await createEmiLoan(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'pay_emi': {
        const loanId = parseInt(String(data.loan_id || data.id || '0'), 10);
        if (!loanId) return jsonResponse({ success: false, message: 'Loan ID is required.' }, 400);

        const loan = (await getEmiLoanById(db, loanId, user.userId)) as any;
        if (!loan) return jsonResponse({ success: false, message: 'EMI loan not found.' }, 404);

        const totalMonths = Number(loan.total_months || 1);
        const curPaid = Number(loan.paid_months || 0);
        if (curPaid >= totalMonths) {
          return jsonResponse({ success: false, message: 'This loan is already fully paid.' }, 400);
        }

        const nextPaid = curPaid + 1;
        const nextActive = nextPaid >= totalMonths ? 0 : 1;
        const amount = data.amount !== undefined ? parseFloat(String(data.amount)) : Number(loan.emi_amount || 0);
        const paidDate = optionalDate(data.paid_date) || getLocalDateString();
        const note = typeof data.note === 'string' ? data.note.trim() : `Installment ${nextPaid}/${totalMonths}`;

        if (isNaN(amount) || amount <= 0) {
          return jsonResponse({ success: false, message: 'Payment amount must be positive.' }, 400);
        }

        const paymentId = await payEmiInstallment(db, loanId, user.userId, nextPaid, nextActive, {
          amount,
          paid_date: paidDate,
          installment_no: nextPaid,
          note,
        });
        return jsonResponse({ success: true, id: paymentId, paid_months: nextPaid });
      }

      case 'delete_emi': {
        const loanId = parseInt(String(data.id || '0'), 10);
        if (!loanId) return jsonResponse({ success: false, message: 'Loan ID is required.' }, 400);
        const changes = await deleteEmiLoan(db, loanId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'EMI loan not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'delete_emi_payment': {
        const paymentId = parseInt(String(data.id || '0'), 10);
        if (!paymentId) return jsonResponse({ success: false, message: 'EMI payment ID is required.' }, 400);
        const changes = await deleteEmiPayment(db, paymentId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'EMI payment not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Udhar/EMI API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process Udhar / EMI request.' }, 500);
  }
};
