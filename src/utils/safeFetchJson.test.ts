import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonResponse } from './safeFetchJson.ts';

function mockResponse(body: string, status = 200, contentType = 'application/json'): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': contentType },
  });
}

test('parseJsonResponse parses valid 200 OK JSON payloads', async () => {
  const res = mockResponse(JSON.stringify({ success: true, user: { name: 'Arjun' } }), 200);
  const parsed = await parseJsonResponse(res);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.status, 200);
  assert.equal(parsed.isJson, true);
  assert.deepEqual(parsed.data, { success: true, user: { name: 'Arjun' } });
  assert.equal(parsed.errorMessage, undefined);
});

test('parseJsonResponse parses structured 4xx JSON errors without throwing', async () => {
  const res = mockResponse(
    JSON.stringify({ success: false, error: 'INVALID_CREDENTIALS', message: 'Invalid password.' }),
    401
  );
  const parsed = await parseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.status, 401);
  assert.equal(parsed.isJson, true);
  assert.equal(parsed.data?.error, 'INVALID_CREDENTIALS');
  assert.equal(parsed.errorMessage, 'Invalid password.');
});

test('parseJsonResponse handles HTML error pages cleanly instead of SyntaxError', async () => {
  const html = '<html><head><title>502 Server Error</title></head><body>Bad Gateway</body></html>';
  const res = mockResponse(html, 502, 'text/html');
  const parsed = await parseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.status, 502);
  assert.equal(parsed.isJson, false);
  assert.equal(parsed.data, null);
  assert.match(parsed.errorMessage || '', /HTML page \(HTTP 502\)/i);
});

test('parseJsonResponse handles <!doctype html> SPA fallback HTML with 200 status safely', async () => {
  const html = '<!doctype html><html><head><title>App</title></head><body></body></html>';
  const res = mockResponse(html, 200, 'text/html');
  const parsed = await parseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.isJson, false);
  assert.equal(parsed.data, null);
  assert.match(parsed.errorMessage || '', /HTML page/i);
});

test('parseJsonResponse handles empty response bodies safely', async () => {
  const res = mockResponse('', 500, 'text/plain');
  const parsed = await parseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.isJson, false);
  assert.match(parsed.errorMessage || '', /empty response \(HTTP 500\)/i);
});
