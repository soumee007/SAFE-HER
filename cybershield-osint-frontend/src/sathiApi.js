const browserHost = window.location.hostname || 'localhost';
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV || window.location.protocol === 'https:' ? '' : `http://${browserHost}:8000`);
const BASE = API_BASE_URL.replace(/\/$/, '');

async function request(path, options = {}) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers,
  };
  const response = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `SATHI API request failed (${response.status})`);
  }
  return response.json();
}

export const sathiApi = {
  base: BASE,
  health: () => request('/api/v1/health'),
  list: (collection, profileId) => request(`/api/v1/sathi/entries?${new URLSearchParams({ collection, profile_id: profileId })}`),
  create: (entry) => request('/api/v1/sathi/entries', { method: 'POST', body: JSON.stringify(entry) }),
  acknowledge: (id, profileId) => request(`/api/v1/sathi/entries/${id}/acknowledge`, {
    method: 'PATCH',
    body: JSON.stringify({ profile_id: profileId }),
  }),
  remove: (id, profileId) => request(`/api/v1/sathi/entries/${id}?profile_id=${encodeURIComponent(profileId)}`, { method: 'DELETE' }),
};
