// Localised rendering of server lifecycle responses.
//
// PATCH /api/bookings, POST /api/payments/cancel|checkout, POST|PATCH
// /api/disputes, PATCH /api/admin, POST /api/quotes and POST /api/uploads
// answer with machine codes next to their English text:
//   success → { message, messageCode, messageParams?, warning?, warningCode? }
//   failure → { error, code }
// The UI shows the dictionary string for a known code (t.serverMessages) and
// falls back to the server's English text for anything it doesn't know, so a
// new backend code is never swallowed — it just isn't translated yet.
//
// messageParams: `amount` / `price` / `total` are EUR numbers, `hours` a
// number. A template that needs a param the response didn't carry (e.g. the
// admin variant of CANCELLATION_FEE_CAPTURED has no `hours`) also falls back
// to the server text rather than rendering a raw `{hours}`.

import type { Dictionary } from './types';
import { fill } from './format';

type Params = Record<string, unknown> | null | undefined;
type Overrides = Partial<Record<string, string>>;

const MONEY_PARAMS = new Set(['amount', 'price', 'total']);

function formatParams(params: Params): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!params || typeof params !== 'object') return out;
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    const n = typeof v === 'number' ? v : Number(v);
    if (MONEY_PARAMS.has(k) && Number.isFinite(n)) out[k] = `€${n.toFixed(2)}`;
    else if (typeof v === 'number' || typeof v === 'string') out[k] = v;
  }
  return out;
}

function lookup(t: Dictionary, code: string): string | undefined {
  const s = t.serverMessages;
  const table = (s.success as Record<string, string>)[code]
    ?? (s.warnings as Record<string, string>)[code]
    ?? (s.errors as Record<string, string>)[code];
  return typeof table === 'string' ? table : undefined;
}

/**
 * The text for one server code. `fallback` is the server's English text (or a
 * local generic string) and is used when the code is unknown, missing, or its
 * template needs a param the response didn't send.
 */
export function serverMessage(
  t: Dictionary,
  code: string | null | undefined,
  params?: Params,
  fallback?: string | null,
): string {
  const fb = typeof fallback === 'string' ? fallback : '';
  if (!code) return fb;
  // WARNING is the server's generic bucket: its own text is the specific one.
  if (code === 'WARNING' && fb) return fb;
  const template = lookup(t, code);
  if (!template) return fb;
  const vars = formatParams(params);
  const filled = fill(template, vars);
  if (/\{\w+\}/.test(filled)) return fb || filled.replace(/\s*\{\w+\}/g, '');
  return filled;
}

/** Success toast text + optional warning text for a 2xx lifecycle response. */
export function serverSuccess(t: Dictionary, data: any): { message: string; warning: string } {
  return {
    message: serverMessage(t, data?.messageCode, data?.messageParams, typeof data?.message === 'string' ? data.message : ''),
    warning: data?.warning || data?.warningCode
      ? serverMessage(t, data?.warningCode, data?.messageParams, typeof data?.warning === 'string' ? data.warning : '')
      : '',
  };
}

/**
 * Error text for a non-2xx response `{ error, code }`. `overrides` replaces the
 * text for a code where the call site knows more than the code alone (e.g.
 * IN_PROGRESS on a cancel means "the job already started").
 */
export function serverError(t: Dictionary, data: any, fallback: string, overrides?: Overrides): string {
  const code = typeof data?.code === 'string' ? data.code : null;
  if (code && overrides?.[code]) return overrides[code] as string;
  const serverText = typeof data?.error === 'string' && data.error ? data.error : fallback;
  return serverMessage(t, code, null, serverText);
}

/**
 * Error text for a failed POST /api/uploads (no URL is ever kept on failure).
 * 503 STORAGE_NOT_CONFIGURED / 502 UPLOAD_FAILED carry codes; 413 / 415 don't,
 * so they are recognised by status.
 */
export function uploadError(t: Dictionary, status: number, data: any): string {
  const c = t.serverMessages.context;
  if (typeof data?.code === 'string' && lookup(t, data.code)) return serverMessage(t, data.code);
  if (status === 413) return c.fileTooLarge;
  if (status === 415) return c.fileTypeUnsupported;
  if (status === 503) return t.serverMessages.errors.STORAGE_NOT_CONFIGURED;
  return serverError(t, data, t.serverMessages.errors.UPLOAD_FAILED);
}

/** True when uploads are off for everyone, so a batch should stop retrying. */
export function isStorageUnavailable(status: number, data: any): boolean {
  return status === 503 || data?.code === 'STORAGE_NOT_CONFIGURED';
}
