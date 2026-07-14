// auth.ts — 100% JWT authentication via Express backend.
// No Supabase dependency.

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = 'tdp_core_auth_token';
const listeners: Array<(event: string, session: any) => void> = [];

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function notify(event: string, session: any) {
  listeners.forEach(cb => { try { cb(event, session); } catch {} });
}

async function apiRequest(path: string, options?: RequestInit) {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });
    return await res.json();
  } catch {
    return null;
  }
}

async function login(email: string, password: string) {
  const json = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (json?.ok && json.token) {
    setToken(json.token);
    if (json.tenants?.length === 1) {
      localStorage.setItem('tdp_core_tenant_id', json.tenants[0].id);
    }
    const session = { user: json.user, access_token: json.token, tenants: json.tenants || [] };
    notify('SIGNED_IN', session);
    return { data: { user: json.user, session }, error: null };
  }
  return { data: null, error: new Error(json?.error || 'Credenciales inválidas') };
}

async function getSession() {
  const token = getToken();
  if (!token) return { data: { session: null }, error: null };
  const json = await apiRequest('/api/auth/session', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (json?.ok && json.user) {
    // Fetch tenants
    const tenantsJson = await apiRequest('/api/tenants', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const tenants = tenantsJson?.tenants || [];
    return { data: { session: { user: json.user, access_token: token, tenants } }, error: null };
  }
  clearToken();
  return { data: { session: null }, error: null };
}

async function signOut() {
  const token = getToken();
  clearToken();
  localStorage.removeItem('tdp_core_tenant_id');
  notify('SIGNED_OUT', null);
  if (token) {
    apiRequest('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  return { error: null };
}

function onAuthStateChange(cb: (event: string, session: any) => void) {
  listeners.push(cb);
  const handler = (e: StorageEvent) => {
    if (e.key === TOKEN_KEY) {
      if (e.newValue) notify('SIGNED_IN', { user: null, access_token: e.newValue });
      else notify('SIGNED_OUT', null);
    }
  };
  window.addEventListener('storage', handler);
  return {
    data: {
      subscription: {
        unsubscribe: () => {
          const idx = listeners.indexOf(cb);
          if (idx >= 0) listeners.splice(idx, 1);
          window.removeEventListener('storage', handler);
        },
      },
    },
  };
}

export const auth = {
  login,
  getSession,
  signOut,
  onAuthStateChange,
};
