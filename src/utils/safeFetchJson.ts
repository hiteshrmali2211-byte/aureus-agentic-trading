/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  isJson: boolean;
  errorMessage?: string;
}

/**
 * Safely parses a Fetch Response body as JSON without throwing raw SyntaxErrors
 * when a proxy, CDN, or server error page returns HTML (e.g. `<html><head>...`).
 */
export async function parseJsonResponse<T = any>(res: Response): Promise<SafeJsonResult<T>> {
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const contentType = res.headers?.get('content-type')?.toLowerCase() || '';

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      isJson: false,
      errorMessage: res.ok
        ? undefined
        : `Server returned an empty response (HTTP ${res.status}). Please try again.`,
    };
  }

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    contentType.includes('text/html');

  if (looksLikeHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      isJson: false,
      errorMessage: `Server returned an unexpected HTML page (HTTP ${res.status || 502}) instead of JSON. Please refresh or retry in a moment.`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      isJson: true,
      errorMessage: res.ok
        ? undefined
        : ((parsed as any)?.message || (parsed as any)?.error || `Request failed (HTTP ${res.status}).`),
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      isJson: false,
      errorMessage: `Server returned an invalid non-JSON response (HTTP ${res.status}). Please try again.`,
    };
  }
}
