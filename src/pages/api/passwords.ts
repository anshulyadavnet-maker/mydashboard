import type { APIRoute } from 'astro';
import {
  getDB,
  getPasswords,
  getPasswordById,
  createPassword,
  updatePassword,
  deletePassword,
  getUserSecurityState,
  saveUserVaultSetup,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getCategoryColor } from '../../lib/passwordColors';

function isEncryptedPayload(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (!val.startsWith('enc:v1:')) return false;
  const parts = val.split(':');
  return parts.length === 4 && parts[2].length > 0 && parts[3].length > 0;
}

export const GET: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const url = new URL(request.url);
  const all = url.searchParams.get('all') === '1';
  const passwordId = parseInt(url.searchParams.get('id') || '0', 10);

  try {
    const db = getDB(context);
    if (all) {
      const items = (await getPasswords(db, user.userId)) as any[];
      return jsonResponse({
        success: true,
        items: items.map((i) => ({ id: i.id, password: i.password })),
      });
    }

    if (!passwordId) {
      return jsonResponse({ success: false, message: 'Password ID is required.' }, 400);
    }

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

  const action = String(data.action || '');
  const db = getDB(context);

  try {
    if (action === 'setup_vault') {
      const vaultSalt = typeof data.vault_salt === 'string' ? data.vault_salt.trim() : '';
      const vaultVerifier = typeof data.vault_verifier === 'string' ? data.vault_verifier.trim() : '';
      if (!vaultSalt || !isEncryptedPayload(vaultVerifier)) {
        return jsonResponse({ success: false, message: 'Valid vault salt and encrypted verifier are required.' }, 400);
      }

      const secState = (await getUserSecurityState(db, user.userId)) as any;
      if (secState?.vault_verifier) {
        return jsonResponse({ success: false, message: 'Vault is already initialized. Use Change Master Passphrase instead.' }, 409);
      }

      await saveUserVaultSetup(db, user.userId, vaultSalt, vaultVerifier);
      return jsonResponse({ success: true });
    }

    if (action === 'encrypt_batch') {
      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) return jsonResponse({ success: true, updated: 0 });

      const stmts = [];
      for (const entry of items) {
        const pid = parseInt(String(entry?.id || '0'), 10);
        const enc = entry?.password;
        if (!pid || !isEncryptedPayload(enc)) {
          return jsonResponse({ success: false, message: 'All batch items must use valid encrypted payloads.' }, 400);
        }
        stmts.push(
          db.prepare('UPDATE passwords SET password = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?')
            .bind(enc, pid, user.userId)
        );
      }
      await db.batch(stmts);
      return jsonResponse({ success: true, updated: stmts.length });
    }

    if (action === 'rekey_vault') {
      const vaultSalt = typeof data.vault_salt === 'string' ? data.vault_salt.trim() : '';
      const vaultVerifier = typeof data.vault_verifier === 'string' ? data.vault_verifier.trim() : '';
      const items = Array.isArray(data.items) ? data.items : [];

      if (!vaultSalt || !isEncryptedPayload(vaultVerifier)) {
        return jsonResponse({ success: false, message: 'Valid new vault salt and verifier are required.' }, 400);
      }

      const existing = (await getPasswords(db, user.userId)) as any[];
      const encryptedExistingCount = existing.filter((i) => isEncryptedPayload(i.password)).length;
      if (encryptedExistingCount > items.length) {
        return jsonResponse({ success: false, message: 'All encrypted entries must be re-encrypted with the new passphrase.' }, 400);
      }

      const stmts = [
        db.prepare('UPDATE users SET vault_salt = ?, vault_verifier = ? WHERE id = ?')
          .bind(vaultSalt, vaultVerifier, user.userId),
      ];

      for (const entry of items) {
        const pid = parseInt(String(entry?.id || '0'), 10);
        const enc = entry?.password;
        if (!pid || !isEncryptedPayload(enc)) {
          return jsonResponse({ success: false, message: 'Invalid re-encrypted entry payload.' }, 400);
        }
        stmts.push(
          db.prepare('UPDATE passwords SET password = ?, updated_at = datetime(\'now\') WHERE id = ? AND user_id = ?')
            .bind(enc, pid, user.userId)
        );
      }

      await db.batch(stmts);
      return jsonResponse({ success: true });
    }

    const { id, service_name, service_id, email, password, category, website_url } = data;
    const passwordId = parseInt(String(id || '0'), 10);
    const safeService = typeof service_name === 'string' ? service_name.trim() : '';
    const safePassword = typeof password === 'string' ? password : '';
    const safeCategory = typeof category === 'string' ? category.trim() : '';
    // Auto-assign color deterministically from the website category
    const autoCategoryColor = getCategoryColor(safeCategory);

    const details = {
      service_name: safeService,
      service_id: typeof service_id === 'string' ? service_id : '',
      email: typeof email === 'string' ? email : '',
      password: safePassword,
      category: safeCategory,
      color: autoCategoryColor,
      website_url: typeof website_url === 'string' ? website_url : '',
    };

    if (action === 'create' || action === 'update') {
      const secState = (await getUserSecurityState(db, user.userId)) as any;
      if (secState?.vault_verifier && !isEncryptedPayload(safePassword)) {
        return jsonResponse(
          { success: false, message: 'Vault encryption is enabled. Client-side encryption is required.' },
          400
        );
      }
    }

    if (action === 'create') {
      if (!safeService || !safePassword) {
        return jsonResponse({ success: false, message: 'Service name and password are required.' }, 400);
      }
      const createdId = await createPassword(db, user.userId, details);
      return jsonResponse({ success: true, id: createdId, color: autoCategoryColor });
    }

    if (action === 'update') {
      if (!passwordId || !safeService || !safePassword) {
        return jsonResponse({ success: false, message: 'ID, service name, and password are required.' }, 400);
      }
      const changes = await updatePassword(db, passwordId, user.userId, details);
      if (!changes) return jsonResponse({ success: false, message: 'Password entry not found.' }, 404);
      return jsonResponse({ success: true, color: autoCategoryColor });
    }

    if (action === 'delete') {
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
