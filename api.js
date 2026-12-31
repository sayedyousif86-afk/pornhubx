
const API_BASE_URL = 'https://pornhubx.live';

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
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
  health() {
    return apiRequest('/api/health');
  },

  getProducts(limit = 20) {
    return apiRequest(
      `/api/products?limit=${encodeURIComponent(limit)}`
    );
  },

  getCategories() {
    return apiRequest('/api/categories');
  },
};

export default api;
