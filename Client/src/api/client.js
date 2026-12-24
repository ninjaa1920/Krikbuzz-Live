const API_URL = import.meta.env.VITE_API_URL;
export const TOKEN_KEY = "krikbuzz_token";

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export async function apiFetch(path, options = {}) {
  const { method = "GET", body, token, auth = false } = options;

  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const finalToken =
    token !== undefined ? token : auth ? getStoredToken() : null;
  if (finalToken) {
    headers.Authorization = `Bearer ${finalToken}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return data;
}