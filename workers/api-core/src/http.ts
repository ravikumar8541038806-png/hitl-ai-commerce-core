// HTTP helpers: JSON responses, CORS headers, body parsing, admin auth.

import type { Env } from './env';

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'Content-Type, Authorization, X-Admin-Secret',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const BASE_HEADERS: Record<string, string> = {
  ...CORS_HEADERS,
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

export function json(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...BASE_HEADERS, ...extraHeaders },
  });
}

export function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

export function methodNotAllowed(allowed: string[]): Response {
  return json({ error: 'Method not allowed.' }, 405, { allow: allowed.join(', ') });
}

export function preflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...CORS_HEADERS, 'access-control-max-age': '86400' },
  });
}

export type JsonBodyResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Reads a JSON object body with a size cap. Rejects non-object JSON. */
export async function readJsonBody<T>(
  request: Request,
  maxChars = 16_000,
): Promise<JsonBodyResult<T>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, error: 'Could not read the request body.' };
  }

  if (text.length > maxChars) {
    return { ok: false, error: `Request body is too large (max ${maxChars} characters).` };
  }
  if (text.trim().length === 0) {
    return { ok: false, error: 'Request body is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Request body is not valid JSON.' };
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  return { ok: true, data: parsed as T };
}

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

function readProvidedSecret(request: Request): string | null {
  const headerSecret = request.headers.get('x-admin-secret');
  if (headerSecret !== null) return headerSecret;

  const authorization = request.headers.get('authorization');
  if (authorization !== null && authorization.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim();
  }
  return null;
}

/**
 * Checks the admin secret from the X-Admin-Secret header (or Authorization: Bearer).
 * Returns a Response when access is denied, or null when access is allowed.
 */
export function requireAdmin(request: Request, env: Env): Response | null {
  const expected = env.ADMIN_AUTH_SECRET;
  if (!expected || expected.trim().length === 0) {
    return errorJson('Admin access is not configured.', 503);
  }
  const provided = readProvidedSecret(request);
  if (!provided || !timingSafeEqual(provided, expected)) {
    return errorJson('Unauthorized.', 401);
  }
  return null;
}
