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

  /**
   * Upload to R2 via Worker.
   * - Small files: single POST /api/upload
   * - Large files: chunked multipart (avoids 413)
   * onProgress(0–100) optional
   */
  async uploadMedia(
    uri,
    fileName = 'upload.bin',
    mimeType = 'application/octet-stream',
    onProgress
  ) {
    const token = getAuthToken();
    const res = await fetch(uri);
    const blob = await res.blob();
    // reassignable for extension fix below
    fileName = fileName || 'upload.bin';
    const type = blob.type || mimeType || 'application/octet-stream';
    const size = blob.size || 0;
    // Prefer real MIME for iPhone .mov / quicktime so R2 stores correct type
    if (type.includes('quicktime') || type.includes('mov')) {
      fileName = (fileName || 'video').replace(/\.[^.]+$/, '') + '.mov';
    } else if (type.includes('webm')) {
      fileName = (fileName || 'video').replace(/\.[^.]+$/, '') + '.webm';
    } else if (type.includes('mp4') || type.includes('m4v')) {
      fileName = (fileName || 'video').replace(/\.[^.]+$/, '') + '.mp4';
    }
    const CHUNK = 5 * 1024 * 1024; // 5MB parts — under CF limits
    const report = (n) => {
      try {
        if (typeof onProgress === 'function') onProgress(Math.max(0, Math.min(100, Math.round(n))));
      } catch (_) {}
    };

    // Small file path
    if (size > 0 && size <= 8 * 1024 * 1024) {
      report(5);
      const form = new FormData();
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
      report(100);
      return data;
    }

    // Chunked multipart for large videos (fixes 413)
    report(1);
    const initRes = await fetch(`${API_BASE_URL}/api/upload/init`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ fileName, contentType: type }),
    });
    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok) {
      throw new Error(initData.error || initData.message || `Upload init failed: ${initRes.status}`);
    }
    const { key, uploadId } = initData;
    if (!key || !uploadId) throw new Error('Upload init missing key/uploadId');

    const totalParts = Math.max(1, Math.ceil(size / CHUNK));
    const parts = [];
    for (let i = 0; i < totalParts; i += 1) {
      const start = i * CHUNK;
      const end = Math.min(size, start + CHUNK);
      const chunk = blob.slice(start, end);
      const partNumber = i + 1;
      const partRes = await fetch(
        `${API_BASE_URL}/api/upload/part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`,
        {
          method: 'PUT',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: chunk,
        }
      );
      const partData = await partRes.json().catch(() => ({}));
      if (!partRes.ok) {
        throw new Error(
          partData.error || partData.message || `Upload part ${partNumber} failed: ${partRes.status}`
        );
      }
      parts.push({ partNumber, etag: partData.etag });
      report(((i + 1) / totalParts) * 95);
    }

    const doneRes = await fetch(`${API_BASE_URL}/api/upload/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key, uploadId, parts, contentType: type }),
    });
    const doneData = await doneRes.json().catch(() => ({}));
    if (!doneRes.ok) {
      throw new Error(doneData.error || doneData.message || `Upload complete failed: ${doneRes.status}`);
    }
    report(100);
    return doneData;
  },

  createPurchase(payload) {
    return apiRequest('/api/purchases', {
      method: 'POST',
      body: payload,
    });
  },

  getMyPurchases() {
    return apiRequest('/api/purchases');
  },

  confirmPurchase({ purchase_id, tx_hash }) {
    return apiRequest('/api/purchases/confirm', {
      method: 'POST',
      body: { purchase_id, tx_hash },
    });
  },

  subscribe(creatorId) {
    return apiRequest('/api/subscribe', {
      method: 'POST',
      body: { creator_id: creatorId },
    });
  },

  buyMembership(plan) {
    return apiRequest('/api/membership/buy', {
      method: 'POST',
      body: { plan },
    });
  },
};

export default api;
