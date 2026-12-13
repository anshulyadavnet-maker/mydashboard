import type { APIRoute } from 'astro';
import { clearCookieHeader, isHttpsRequest } from '../../../lib/auth';

export const POST: APIRoute = async (context) => {
  return new Response(null, {
    status: 302,
    headers: {
      'Set-Cookie': clearCookieHeader(isHttpsRequest(context)),
      'Location': '/login',
      'Cache-Control': 'no-store',
    },
  });
};
