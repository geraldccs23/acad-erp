// supabase.ts — Wrapper that redirects all data calls to the Express backend via apiClient.
// This maintains backward compatibility with all existing `supabase.from()` calls
// while routing everything through PostgreSQL directly.

import { api } from './apiClient';

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = 'tdp_core_auth_token';

async function apiRequest(path: string, options?: RequestInit) {
  try {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options?.headers,
      },
    });
    return await res.json();
  } catch {
    return null;
  }
}

function mockSubscription() {
  return { unsubscribe: () => {} };
}

export const supabase = {
  auth: {
    getSession: async () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) return { data: { session: null }, error: null };
      const json = await apiRequest('/api/auth/session');
      if (json?.ok && json.user) {
        return { data: { session: { user: json.user, access_token: token } }, error: null };
      }
      localStorage.removeItem(TOKEN_KEY);
      return { data: { session: null }, error: null };
    },

    getUser: async () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) return { data: { user: null }, error: null };
      const json = await apiRequest('/api/auth/session');
      if (json?.ok && json.user) {
        return { data: { user: json.user }, error: null };
      }
      return { data: { user: null }, error: null };
    },

    signOut: async () => {
      localStorage.removeItem(TOKEN_KEY);
      return { error: null };
    },

    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const json = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (json?.ok && json.token) {
        localStorage.setItem(TOKEN_KEY, json.token);
        return { data: { user: json.user, session: { user: json.user, access_token: json.token } }, error: null };
      }
      return { data: { user: null, session: null }, error: new Error(json?.error || 'Login failed') };
    },

    onAuthStateChange: (_cb: any) => {
      return { data: { subscription: mockSubscription() } };
    },
  },

  from: (table: string) => api.from(table),

  storage: {
    from: (_bucket: string) => ({
      upload: async () => ({ data: null, error: new Error('Storage disabled') }),
      getPublicUrl: (_path: string) => ({ data: { publicUrl: '' } }),
      list: async () => ({ data: [], error: null }),
      remove: async () => ({ data: null, error: null }),
    }),
  },

  channel: (_name: string) => ({
    on: (_type: string, _filter: any, _cb: any) => ({
      on: (_t: string, _f: any, _c: any) => ({
        subscribe: () => 'mock',
        unsubscribe: () => {},
      }),
      subscribe: () => 'mock',
      unsubscribe: () => {},
    }),
    subscribe: (_cb?: any) => 'mock',
    unsubscribe: () => {},
  }),

  removeChannel: (_ch: any) => {},

  rpc: async (_fn: string, _params?: any) => ({
    data: null,
    error: new Error('RPC not supported — use Express endpoints'),
  }),
};
