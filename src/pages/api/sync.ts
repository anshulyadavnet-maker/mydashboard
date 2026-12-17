import type { APIRoute } from 'astro';
import { getDB } from '../../lib/db';
import { jsonResponse } from '../../lib/security';
import {
  SUPPORTED_SYNC_TOOLS,
  UNSUPPORTED_SYNC_TOOLS,
  isSupportedSyncTool,
  getSyncItems,
} from '../../lib/sync';

export const GET: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const url = new URL(request.url);
  const rawTool = (url.searchParams.get('tool') || '').trim().toLowerCase();
  const since = url.searchParams.get('since');

  if (!rawTool) {
    return jsonResponse(
      {
        success: false,
        code: 'MISSING_TOOL',
        message: 'Query parameter "tool" is required.',
        supported_tools: SUPPORTED_SYNC_TOOLS,
      },
      400
    );
  }

  if ((UNSUPPORTED_SYNC_TOOLS as readonly string[]).includes(rawTool)) {
    return jsonResponse(
      {
        success: false,
        code: 'TOOL_UNSUPPORTED',
        tool: rawTool,
        message:
          'Sync for "passwords" is disabled on /api/sync to protect vault secrets. Passwords use client-side zero-knowledge encryption (PBKDF2-SHA256 + AES-GCM-256) and cannot be synced until the client supports the Master Passphrase handshake.',
      },
      400
    );
  }

  if (!isSupportedSyncTool(rawTool)) {
    return jsonResponse(
      {
        success: false,
        code: 'INVALID_TOOL',
        tool: rawTool,
        message: `Unsupported sync tool "${rawTool}".`,
        supported_tools: SUPPORTED_SYNC_TOOLS,
      },
      400
    );
  }

  try {
    const db = getDB(context);
    const items = await getSyncItems(db, user.userId, rawTool, since);
    return jsonResponse({
      success: true,
      tool: rawTool,
      synced_at: new Date().toISOString(),
      items,
    });
  } catch (err) {
    console.error('Sync API error:', err);
    return jsonResponse({ success: false, message: 'Unable to sync requested tool data.' }, 500);
  }
};
