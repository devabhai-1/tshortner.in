/**
 * Calls server-side /api/* endpoints using HttpOnly session cookies.
 * Zero Firebase SDK or API keys exist in browser JavaScript.
 */
export async function apiFetch(path, options = {}) {
  const { method = 'GET', body, headers: extraHeaders = {} } = options;

  const headers = { ...extraHeaders };
  let payload = body;
  if (body !== undefined && typeof body !== 'string') {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    ...(payload !== undefined ? { body: payload } : {}),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = (data && data.code) || '';
    err.data = data;
    throw err;
  }

  return data || {};
}
