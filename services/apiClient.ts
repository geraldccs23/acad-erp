const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = 'tdp_core_auth_token';
const TENANT_KEY = 'tdp_core_tenant_id';

type QueryMode = 'read' | 'insert' | 'update' | 'delete';

interface QueryBuilder {
  select: (columns?: string, options?: { count?: 'exact'; head?: boolean }) => QueryBuilder;
  eq: (col: string, val: any) => QueryBuilder;
  neq: (col: string, val: any) => QueryBuilder;
  in: (col: string, vals: any[]) => QueryBuilder;
  gt: (col: string, val: any) => QueryBuilder;
  gte: (col: string, val: any) => QueryBuilder;
  lt: (col: string, val: any) => QueryBuilder;
  lte: (col: string, val: any) => QueryBuilder;
  ilike: (col: string, pattern: string) => QueryBuilder;
  is: (col: string, val: any) => QueryBuilder;
  or: (filter: string) => QueryBuilder;
  not: (col: string, op: string, val: any) => QueryBuilder;
  filter: (col: string, op: string, val: any) => QueryBuilder;
  match: (query: Record<string, any>) => QueryBuilder;
  contains: (col: string, val: any) => QueryBuilder;
  containedBy: (col: string, val: any) => QueryBuilder;
  overlaps: (col: string, vals: any[]) => QueryBuilder;
  textSearch: (col: string, query: string, opts?: any) => QueryBuilder;
  order: (col: string, opts?: { ascending?: boolean }) => QueryBuilder;
  range: (start: number, end: number) => QueryBuilder;
  limit: (n: number) => QueryBuilder;
  offset: (n: number) => QueryBuilder;
  single: () => Promise<{ data: any; error: any }>;
  maybeSingle: () => Promise<{ data: any; error: any }>;
  then: (onfulfilled?: ((value: { data: any; error: any; count?: number }) => any) | null, onrejected?: ((reason: any) => any) | null) => Promise<{ data: any; error: any; count?: number }>;
  insert: (data: any) => QueryBuilder;
  update: (data: any) => QueryBuilder;
  upsert: (data: any, options?: { onConflict?: string }) => QueryBuilder;
  delete: () => QueryBuilder;
}

class ApiQueryBuilder implements QueryBuilder {
  private tableName: string;
  private params: URLSearchParams;
  private _single = false;
  private _count: 'exact' | null = null;
  private _mode: QueryMode = 'read';
  private _body: any = null;
  private _returnSelect = false;

  private _onConflict: string | null = null;

  constructor(table: string) {
    this.tableName = table;
    this.params = new URLSearchParams();
  }

  select(columns?: string, options?: { count?: 'exact'; head?: boolean }) {
    if (this._mode === 'read') {
      this.params.set('select', columns);
      if (options?.count) this._count = options.count;
    } else {
      // After insert/update/delete, .select() means "return the rows"
      this._returnSelect = true;
    }
    return this;
  }

  eq(col: string, val: any) { this.params.set(`eq_${col}`, String(val)); return this; }
  neq(col: string, val: any) { this.params.set(`neq_${col}`, String(val)); return this; }
  in(col: string, vals: any[]) { this.params.set(`in_${col}`, vals.join(',')); return this; }
  gt(col: string, val: any) { this.params.set(`gt_${col}`, String(val)); return this; }
  gte(col: string, val: any) { this.params.set(`gte_${col}`, String(val)); return this; }
  lt(col: string, val: any) { this.params.set(`lt_${col}`, String(val)); return this; }
  lte(col: string, val: any) { this.params.set(`lte_${col}`, String(val)); return this; }
  ilike(col: string, pattern: string) { this.params.set(`ilike_${col}`, pattern); return this; }
  is(col: string, val: any) { this.params.set(`is_${col}`, val === null ? 'null' : String(val)); return this; }
  or(filter: string) { this.params.set('or', filter); return this; }
  not(_col: string, _op: string, _val: any) { return this; }
  filter(_col: string, _op: string, _val: any) { return this; }
  match(_query: Record<string, any>) { return this; }
  contains(_col: string, _val: any) { return this; }
  containedBy(_col: string, _val: any) { return this; }
  overlaps(_col: string, _vals: any[]) { return this; }
  textSearch(_col: string, _query: string, _opts?: any) { return this; }

  order(col: string, opts?: { ascending?: boolean }) {
    const dir = opts?.ascending === false ? 'desc' : 'asc';
    const existing = this.params.get('order');
    this.params.set('order', existing ? `${existing},${col}.${dir}` : `${col}.${dir}`);
    return this;
  }

  range(start: number, end: number) {
    this.params.set('range_start', String(start));
    this.params.set('range_end', String(end));
    return this;
  }

  limit(n: number) { this.params.set('limit', String(n)); return this; }
  offset(n: number) { this.params.set('offset', String(n)); return this; }

  // --- Write operations ---
  insert(data: any) {
    this._mode = 'insert';
    this._body = Array.isArray(data) ? data : [data];
    return this;
  }

  update(data: any) {
    this._mode = 'update';
    this._body = data;
    return this;
  }

  upsert(data: any, options?: { onConflict?: string }) {
    this._mode = 'insert';
    this._body = Array.isArray(data) ? data : [data];
    this._onConflict = options?.onConflict || null;
    return this;
  }

  delete() {
    this._mode = 'delete';
    return this;
  }

  single() { this._single = true; return this.execute(); }
  maybeSingle() { this._single = true; return this.execute(); }

  private async execute(): Promise<{ data: any; error: any; count?: number }> {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const tenantId = localStorage.getItem(TENANT_KEY) || '';
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${token}`,
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
    };

    try {
      if (this._mode === 'insert') {
        headers['Content-Type'] = 'application/json';
        let url = this._returnSelect
          ? `${API_URL}/api/data/${this.tableName}?select=true`
          : `${API_URL}/api/data/${this.tableName}`;
        if (this._onConflict) url += `${url.includes('?') ? '&' : '?'}on_conflict=${this._onConflict}`;
        const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(this._body) });
        const json = await res.json();
        if (!json.ok) return { data: null, error: new Error(json.error || 'insert failed') };
        return { data: json.data, error: null };
      }

      if (this._mode === 'update') {
        // Extract eq filters to find the target row(s)
        const eqFilters: Record<string, string> = {};
        for (const [key, val] of this.params.entries()) {
          if (key.startsWith('eq_')) eqFilters[key.slice(3)] = val;
        }
        const idVal = eqFilters['id'];
        if (idVal) {
          headers['Content-Type'] = 'application/json';
          const res = await fetch(`${API_URL}/api/data/${this.tableName}/${idVal}`, { method: 'PATCH', headers, body: JSON.stringify(this._body) });
          const json = await res.json();
          if (!json.ok) return { data: null, error: new Error(json.error || 'update failed') };
          return { data: json.data, error: null };
        }
        // Generic update with filters via POST /api/data/:table/query
        headers['Content-Type'] = 'application/json';
        const filters = Object.fromEntries(this.params.entries());
        const res = await fetch(`${API_URL}/api/data/${this.tableName}/query`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'update', filters, data: this._body }),
        });
        const json = await res.json();
        if (!json.ok) return { data: null, error: new Error(json.error || 'update failed') };
        return { data: json.data, error: null };
      }

      if (this._mode === 'delete') {
        const eqFilters: Record<string, string> = {};
        for (const [key, val] of this.params.entries()) {
          if (key.startsWith('eq_')) eqFilters[key.slice(3)] = val;
        }
        const idVal = eqFilters['id'];
        if (idVal) {
          const res = await fetch(`${API_URL}/api/data/${this.tableName}/${idVal}`, { method: 'DELETE', headers });
          const json = await res.json();
          if (!json.ok) return { data: null, error: new Error(json.error || 'delete failed') };
          return { data: null, error: null };
        }
        // Generic delete with filters
        headers['Content-Type'] = 'application/json';
        const filters = Object.fromEntries(this.params.entries());
        const res = await fetch(`${API_URL}/api/data/${this.tableName}/query`, {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ action: 'delete', filters }),
        });
        const json = await res.json();
        if (!json.ok) return { data: null, error: new Error(json.error || 'delete failed') };
        return { data: null, error: null };
      }

      // READ mode (default)
      if (this._single) this.params.set('single', 'true');
      if (this._count) this.params.set('count', this._count);
      return request('GET', `${API_URL}/api/data/${this.tableName}?${this.params.toString()}`);
    } catch (e: any) {
      return { data: null, error: e };
    }
  }

  then(onfulfilled?: ((value: { data: any; error: any; count?: number }) => any) | null, onrejected?: ((reason: any) => any) | null): Promise<{ data: any; error: any; count?: number }> {
    return this.execute().then(onfulfilled as any, onrejected);
  }
}

async function request(method: string, url: string, body?: any): Promise<{ data: any; error: any; count?: number }> {
  try {
    const tenantId = localStorage.getItem(TENANT_KEY) || '';
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${localStorage.getItem(TOKEN_KEY) || ''}`,
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    if (!json.ok) {
      return { data: null, error: new Error(json.error || 'request failed') };
    }
    return { data: json.data, error: null, count: json.count };
  } catch (e: any) {
    return { data: null, error: e };
  }
}

export const api = {
  from(table: string): QueryBuilder {
    return new ApiQueryBuilder(table);
  },

  async insert(table: string, body: any, options?: { select?: boolean }) {
    let url = `${API_URL}/api/data/${table}`;
    if (options?.select) url += '?select=true';
    return request('POST', url, body);
  },

  async update(table: string, id: string | number, body: any, idCol = 'id') {
    return request('PATCH', `${API_URL}/api/data/${table}/${id}?id_col=${idCol}`, body);
  },

  async remove(table: string, id: string | number, idCol = 'id') {
    return request('DELETE', `${API_URL}/api/data/${table}/${id}?id_col=${idCol}`);
  },
};
