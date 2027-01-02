/**
 * PornhubX API client — Cloudflare Worker backend
 * Base: https://pornhubx.live
 *
 * Auth token is stored in memory + localStorage (web) for session restore.
 */

const API_BASE_URL = 'https://pornhubx.live';

const TOKEN_KEY = 'pornhubx_token';

function getStoredToken() {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(TOKEN_KEY) || null;
    }
  } catch (_) {}
  return null;
}

function setStoredToken(token) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    }
  } catch (_) {}
}

let memoryToken = getStoredToken();

export function getAuthToken() {
  return memoryToken || getStoredToken();
}

export function setAuthToken(token) {
  memoryToken = token || null;
  setStoredToken(token);
}

export function clearAuthToken() {
  memoryToken = null;
  setStoredToken(null);
}

async function apiRequest(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const token = options.token !== undefined ? options.token : getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed: ${response.status}`
    );
  }

  return data;
}

export const api = {
  // ── Health ──────────────────────────────────────────────────────────────
  health() {
    return apiRequest('/api/health');
  },

  // ── Auth ────────────────────────────────────────────────────────────────
  async register({ email, username, display_name, password, role = 'customer' }) {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, username, display_name, password, role },
      token: null,
    });
    if (data.token) setAuthToken(data.token);
    return data;
  },

  async login({ email, password }) {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      token: null,
    });
    if (data.token) setAuthToken(data.token);
    return data;
  },

  async logout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (_) {
      // ignore network errors on logout
    }
    clearAuthToken();
    return { ok: true };
  },

  me() {
    return apiRequest('/api/auth/me');
  },

  // ── Public catalog ──────────────────────────────────────────────────────
  getProducts(limit = 20) {
    return apiRequest(`/api/products?limit=${encodeURIComponent(limit)}`);
  },

  getProduct(id) {
    return apiRequest(`/api/products/${encodeURIComponent(id)}`);
  },

  getCategories() {
    return apiRequest('/api/categories');
  },

  getCreators(limit = 20) {
    return apiRequest(`/api/creators?limit=${encodeURIComponent(limit)}`);
  },

  getCreator(username) {
    return apiRequest(`/api/creators/${encodeURIComponent(username)}`);
  },

  // ── Profile ─────────────────────────────────────────────────────────────
  updateProfile(payload) {
    return apiRequest('/api/me', {
      method: 'PATCH',
      body: payload,
    });
  },

  // ── Creator wallet (read-only address) ──────────────────────────────────
  getMyWallet() {
    return apiRequest('/api/me/wallet');
  },

  getMyProducts() {
    return apiRequest('/api/me/products');
  },

  createProduct(payload) {
    return apiRequest('/api/products', {
      method: 'POST',
      body: payload,
    });
  },

  deleteProduct(productId) {
    return apiRequest(`/api/products/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
  },

  /** Multipart upload to Worker → R2. Returns { key, url }. */
  async uploadMedia(uri, fileName = 'upload.bin', mimeType = 'application/octet-stream') {
    const token = getAuthToken();
    const form = new FormData();
    // Web: fetch blob from object URL / blob URL
    const res = await fetch(uri);
    const blob = await res.blob();
    form.append('file', blob, fileName);
    const response = await fetch(`${API_BASE_URL}/api/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || data.message || `Upload failed: ${response.status}`);
    }
    return data;
  },

  createPurchase(payload) {
    return apiRequest('/api/purchases', {
      method: 'POST',
      body: payload,
    });
  },

  subscribe(creatorId) {
    return apiRequest('/api/subscribe', {
      method: 'POST',
      body: { creator_id: creatorId },
    });
  },
};

export default api;
