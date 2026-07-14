// tdp-erp-core — Backend Server
// - Agent API: /api/agent/* (auth: AGENT_TOKEN)
// - Admin API: /api/agent/tokens (auth: ADMIN_API_TOKEN)
// - Data Proxy: /api/data/* (auth: ADMIN_API_TOKEN)
//   Replaces Supabase .from() calls for the frontend

require('dotenv').config();
const express = require("express");
const { Pool } = require("pg");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));
app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (_req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const PORT = process.env.PORT || 3003;
const AGENT_TOKEN = process.env.AGENT_TOKEN || "";
const ADMIN_API_TOKEN = process.env.ADMIN_API_TOKEN || "";
const JWT_SECRET = process.env.JWT_SECRET || "change_me";

// --------------------
// JWT auth
// --------------------
function generateToken(user, permissions, tenantId) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name, permissions: permissions || {}, tenant_id: tenantId || null },
    JWT_SECRET,
    { expiresIn: "24h" }
  );
}

function requireJwt(req, res, next) {
  const h = req.headers["authorization"] || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return res.status(401).json({ ok: false, error: "missing token" });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ ok: false, error: "invalid or expired token" });
  }
}

// POST /api/auth/login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "email and password required" });
    }
    const { rows } = await pool.query(
      "SELECT id, email, name, role, password_hash, is_active FROM public.users WHERE email = $1 LIMIT 1",
      [email.trim().toLowerCase()]
    );
    if (rows.length === 0) {
      return res.status(401).json({ ok: false, error: "invalid credentials" });
    }
    const user = rows[0];
    if (!user.is_active) {
      return res.status(401).json({ ok: false, error: "account disabled" });
    }
    if (!user.password_hash) {
      return res.status(401).json({ ok: false, error: "no password set" });
    }
    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ ok: false, error: "invalid credentials" });
    }
    // Fetch role permissions
    let permissions = {};
    try {
      const { rows: roleRows } = await pool.query(
        "SELECT permissions FROM public.roles WHERE name = $1 AND is_active = true LIMIT 1",
        [user.role]
      );
      if (roleRows.length > 0) permissions = roleRows[0].permissions || {};
    } catch {}
    const token = generateToken(user, permissions, user.default_tenant_id);
    // Fetch user's tenants
    let tenants = [];
    try {
      const { rows: tRows } = await pool.query(
        `SELECT t.id, t.name, t.slug, tu.role as tenant_role
         FROM public.tenants t
         JOIN public.tenant_users tu ON tu.tenant_id = t.id
         WHERE tu.user_id = $1 AND tu.is_active = true AND t.is_active = true
         ORDER BY t.name`,
        [user.id]
      );
      tenants = tRows;
    } catch {}
    res.json({
      ok: true,
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, permissions, default_tenant_id: user.default_tenant_id },
      tenants,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/auth/session
app.get("/api/auth/session", requireJwt, async (req, res) => {
  // Fetch latest permissions from DB in case role was updated
  let permissions = req.user.permissions || {};
  try {
    const { rows } = await pool.query(
      "SELECT permissions FROM public.roles WHERE name = $1 AND is_active = true LIMIT 1",
      [req.user.role]
    );
    if (rows.length > 0) permissions = rows[0].permissions || {};
  } catch {}
  res.json({
    ok: true,
    user: { id: req.user.id, email: req.user.email, name: req.user.name, role: req.user.role, permissions, default_tenant_id: req.user.tenant_id },
  });
});

// POST /api/auth/logout
app.post("/api/auth/logout", requireJwt, async (_req, res) => {
  res.json({ ok: true });
});

// --------------------
// Admin-only middleware (JWT + role=admin)
// --------------------
function requireAdmin(req, res, next) {
  requireJwt(req, res, () => {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }
    next();
  });
}

// Permission check helper (for future use)
function requirePermission(module, action) {
  return (req, res, next) => {
    if (req.user?.role === "admin") return next();
    const perms = req.user?.permissions || {};
    if (perms[module]?.[action]) return next();
    return res.status(403).json({ ok: false, error: "forbidden" });
  };
}

// --------------------
// Users CRUD
// --------------------

// GET /api/users — list all users (no password_hash)
app.get("/api/users", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, email, name, role, is_active, created_at, updated_at FROM public.users ORDER BY email ASC"
    );
    res.json({ ok: true, users: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/users — create user
app.post("/api/users", requireAdmin, async (req, res) => {
  try {
    const { email, name, role, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "email and password required" });
    }
    const userRole = role || "waiter";
    const hash = bcrypt.hashSync(password, 10);
    const { rows } = await pool.query(
      "INSERT INTO public.users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, email, name, role, is_active, created_at, updated_at",
      [email.trim().toLowerCase(), name || email.trim().toLowerCase(), userRole, hash]
    );
    res.json({ ok: true, user: rows[0] });
  } catch (e) {
    const msg = e?.constraint === "users_email_key" ? "email already exists" : String(e?.message || e);
    res.status(400).json({ ok: false, error: msg });
  }
});

// PATCH /api/users/:id — update user (role, active, name)
app.patch("/api/users/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, role, is_active, password } = req.body || {};
    const sets = [];
    const params = [];
    let idx = 0;

    if (name !== undefined) { idx++; sets.push(`name = $${idx}`); params.push(name); }
    if (role !== undefined) { idx++; sets.push(`role = $${idx}`); params.push(role); }
    if (is_active !== undefined) { idx++; sets.push(`is_active = $${idx}`); params.push(is_active); }
    if (password !== undefined) { idx++; sets.push(`password_hash = $${idx}`); params.push(bcrypt.hashSync(password, 10)); }

    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields to update" });

    idx++; params.push(id);
    const { rows } = await pool.query(
      `UPDATE public.users SET ${sets.join(", ")} WHERE id = $${idx} RETURNING id, email, name, role, is_active, created_at, updated_at`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "user not found" });
    res.json({ ok: true, user: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/users/:id — deactivate user (soft delete)
app.delete("/api/users/:id", requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.users SET is_active = false WHERE id = $1 AND is_active = true",
      [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "user not found or already inactive" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// --------------------
// Roles CRUD
// --------------------

// GET /api/roles
app.get("/api/roles", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, label, description, permissions, is_active, created_at, updated_at FROM public.roles ORDER BY label ASC"
    );
    res.json({ ok: true, roles: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/roles
app.post("/api/roles", requireAdmin, async (req, res) => {
  try {
    const { name, label, description } = req.body || {};
    if (!name || !label) return res.status(400).json({ ok: false, error: "name and label required" });
    const { rows } = await pool.query(
      "INSERT INTO public.roles (name, label, description) VALUES ($1, $2, $3) RETURNING id, name, label, description, is_active, created_at, updated_at",
      [name.trim().toLowerCase(), label.trim(), description || null]
    );
    res.json({ ok: true, role: rows[0] });
  } catch (e) {
    const msg = e?.constraint === "roles_name_key" ? "role name already exists" : String(e?.message || e);
    res.status(400).json({ ok: false, error: msg });
  }
});

// PATCH /api/roles/:id
app.patch("/api/roles/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { label, description, is_active, permissions } = req.body || {};
    const sets = [];
    const params = [];
    let idx = 0;
    if (label !== undefined) { idx++; sets.push(`label = $${idx}`); params.push(label); }
    if (description !== undefined) { idx++; sets.push(`description = $${idx}`); params.push(description); }
    if (is_active !== undefined) { idx++; sets.push(`is_active = $${idx}`); params.push(is_active); }
    if (permissions !== undefined) { idx++; sets.push(`permissions = $${idx}`); params.push(JSON.stringify(permissions)); }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields to update" });
    idx++; params.push(id);
    const { rows } = await pool.query(
      `UPDATE public.roles SET ${sets.join(", ")} WHERE id = $${idx} RETURNING id, name, label, description, permissions, is_active, created_at, updated_at`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "role not found" });
    res.json({ ok: true, role: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/roles/:id — soft delete
app.delete("/api/roles/:id", requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.roles SET is_active = false WHERE id = $1 AND is_active = true",
      [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "role not found or already inactive" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// --------------------
// Tenants CRUD
// --------------------

// requireTenant: ensures req.user.tenant_id is set and valid
function requireTenant(req, res, next) {
  requireJwt(req, res, () => {
    const tid = req.headers["x-tenant-id"] || req.user?.tenant_id;
    if (!tid) return res.status(400).json({ ok: false, error: "tenant_id required (header x-tenant-id)" });
    req.tenant_id = tid;
    next();
  });
}

// GET /api/tenants — list tenants for current user
app.get("/api/tenants", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.id, t.name, t.slug, t.rif, t.is_active, t.created_at, tu.role as tenant_role
       FROM public.tenants t
       JOIN public.tenant_users tu ON tu.tenant_id = t.id
       WHERE tu.user_id = $1 AND tu.is_active = true AND t.is_active = true
       ORDER BY t.name`,
      [req.user.id]
    );
    res.json({ ok: true, tenants: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/tenants — create tenant (auto-adds creator as owner)
app.post("/api/tenants", requireJwt, async (req, res) => {
  try {
    const { name, rif, phone, email, address } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: t } = await client.query(
        `INSERT INTO public.tenants (name, slug, rif, phone, email, address) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [name, slug, rif || null, phone || null, email || null, address || null]
      );
      await client.query(
        `INSERT INTO public.tenant_users (tenant_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [t[0].id, req.user.id]
      );
      await client.query('COMMIT');
      res.json({ ok: true, tenant: t[0] });
    } catch (e2) {
      await client.query('ROLLBACK');
      throw e2;
    } finally {
      client.release();
    }
  } catch (e) {
    const msg = e?.constraint === "tenants_slug_key" ? "tenant name already exists" : String(e?.message || e);
    res.status(400).json({ ok: false, error: msg });
  }
});

// PATCH /api/tenants/:id — update tenant
app.patch("/api/tenants/:id", requireJwt, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, rif, phone, email, address, is_active } = req.body || {};
    const sets = [];
    const params = [];
    let idx = 0;
    if (name !== undefined) { idx++; sets.push(`name = $${idx}`); params.push(name); }
    if (rif !== undefined) { idx++; sets.push(`rif = $${idx}`); params.push(rif); }
    if (phone !== undefined) { idx++; sets.push(`phone = $${idx}`); params.push(phone); }
    if (email !== undefined) { idx++; sets.push(`email = $${idx}`); params.push(email); }
    if (address !== undefined) { idx++; sets.push(`address = $${idx}`); params.push(address); }
    if (is_active !== undefined) { idx++; sets.push(`is_active = $${idx}`); params.push(is_active); }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields to update" });
    idx++; params.push(id);
    const { rows } = await pool.query(
      `UPDATE public.tenants SET ${sets.join(", ")} WHERE id = $${idx} RETURNING *`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "tenant not found" });
    res.json({ ok: true, tenant: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/tenants/:id — soft delete tenant
app.delete("/api/tenants/:id", requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.tenants SET is_active = false WHERE id = $1 AND is_active = true",
      [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "tenant not found or already inactive" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/tenants/:id/users — list users in a tenant
app.get("/api/tenants/:id/users", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT tu.id as tenant_user_id, tu.role as tenant_role, tu.is_active, tu.created_at,
              u.id as user_id, u.email, u.name, u.role as global_role
       FROM public.tenant_users tu
       JOIN public.users u ON u.id = tu.user_id
       WHERE tu.tenant_id = $1
       ORDER BY u.email`,
      [req.params.id]
    );
    res.json({ ok: true, users: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/tenants/:id/users — add user to tenant
app.post("/api/tenants/:id/users", requireJwt, async (req, res) => {
  try {
    const { user_id, email, role } = req.body || {};
    let targetUserId = user_id;
    if (!targetUserId && email) {
      const { rows } = await pool.query("SELECT id FROM public.users WHERE email = $1", [email.trim().toLowerCase()]);
      if (rows.length === 0) return res.status(404).json({ ok: false, error: "user not found" });
      targetUserId = rows[0].id;
    }
    if (!targetUserId) return res.status(400).json({ ok: false, error: "user_id or email required" });
    const userRole = role || 'viewer';
    const { rows } = await pool.query(
      `INSERT INTO public.tenant_users (tenant_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, is_active = true
       RETURNING *`,
      [req.params.id, targetUserId, userRole]
    );
    res.json({ ok: true, tenant_user: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/tenants/:id/users/:userId — remove user from tenant
app.delete("/api/tenants/:id/users/:userId", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM public.tenant_users WHERE tenant_id = $1 AND user_id = $2",
      [req.params.id, req.params.userId]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/auth/select-tenant — set active tenant in JWT
app.post("/api/auth/select-tenant", requireJwt, async (req, res) => {
  try {
    const { tenant_id } = req.body || {};
    if (!tenant_id) return res.status(400).json({ ok: false, error: "tenant_id required" });
    // Verify user belongs to tenant
    const { rows } = await pool.query(
      "SELECT role FROM public.tenant_users WHERE tenant_id = $1 AND user_id = $2 AND is_active = true",
      [tenant_id, req.user.id]
    );
    if (rows.length === 0) return res.status(403).json({ ok: false, error: "not a member of this tenant" });
    // Fetch tenant info
    const { rows: tenants } = await pool.query("SELECT id, name, slug FROM public.tenants WHERE id = $1 AND is_active = true", [tenant_id]);
    if (tenants.length === 0) return res.status(404).json({ ok: false, error: "tenant not found" });
    // Update user default
    await pool.query("UPDATE public.users SET default_tenant_id = $1 WHERE id = $2", [tenant_id, req.user.id]);
    // Generate new token with tenant_id
    const permissions = req.user.permissions || {};
    const newToken = generateToken(
      { id: req.user.id, email: req.user.email, role: req.user.role, name: req.user.name },
      permissions, tenant_id
    );
    res.json({
      ok: true,
      token: newToken,
      tenant: tenants[0],
      tenant_role: rows[0].role,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// --------------------
// Auth middleware for agent
// --------------------
function requireAuth(req, res, next) {
    const h = req.headers["authorization"] || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    if (!AGENT_TOKEN || token !== AGENT_TOKEN) {
        return res.status(401).json({ ok: false, error: "unauthorized" });
    }
    next();
}

// --------------------
// PG Pool
// --------------------
const pool = new Pool({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    max: Number(process.env.PGPOOL_MAX || 10),
    idleTimeoutMillis: Number(process.env.PGPOOL_IDLE || 30000),
    connectionTimeoutMillis: Number(process.env.PGPOOL_CONN_TIMEOUT || 10000),
});

// --------------------
// Ping
// --------------------
app.get("/api/agent/ping", async (_req, res) => {
    try {
        const r = await pool.query("select now() as now");
        res.json({ ok: true, now: r.rows[0].now });
    } catch (e) {
        res.status(500).json({ ok: false, error: String(e?.message || e) });
    }
});

// --------------------
// Sales lines
// payload: { source_db, extracted_at, lines: [] }
// writes to rg7_hist.sales_lines
// --------------------
app.post("/api/agent/sales_lines", requireAuth, async (req, res) => {
    const { extracted_at, lines } = req.body || {};
    if (!Array.isArray(lines)) {
        return res.status(400).json({ ok: false, error: "lines must be array" });
    }

    const source_db = (req.body?.source_db || "UNKNOWN_DB").toString().trim();

    const client = await pool.connect();
    try {
        await client.query("begin");

        const sql = `
      insert into rg7_hist.sales_lines
      (uniq_key,
       fuente, fecha_hora, tipo_documento, numero_documento,
       codigo_cliente, nombre_cliente, codigo_vendedor, vendedor, sucursal,
       codigo_producto, line_seq,
       descripcion, barra_referencia, marca_producto, categoria_mapeada, categoria_tipo,
       tasa, precio_bs, precio_usd, cantidad, total_bs, total_usd, raw, extracted_at)
      values
      ($1,
       $2,$3,$4,$5,
       $6,$7,$8,$9,$10,
       $11,$12,
       $13,$14,$15,$16,$17,
       $18,$19,$20,$21,$22,$23,$24::jsonb,$25)
      on conflict (uniq_key) do nothing
      returning id
    `;

        let inserted = 0;

        for (const l of lines) {
            const fuente = (l.fuente || l.source || "UNKNOWN").toString().trim();
            const fecha_hora = l.fecha_hora || l.fec_emis || null;

            const tipo_documento =
                ((l.tipo_documento || "UNKNOWN").toString().trim()) || "UNKNOWN";
            const numero_documento =
                ((l.numero_documento || l.doc_num || "UNKNOWN").toString().trim()) ||
                "UNKNOWN";
            const sucursal =
                ((l.sucursal || l.nombre_sucursal || "UNKNOWN").toString().trim()) ||
                "UNKNOWN";
            const codigo_producto =
                ((l.codigo_producto || l.co_art || "UNKNOWN").toString().trim()) ||
                "UNKNOWN";

            const line_seq = Number.isFinite(Number(l.line_seq))
                ? Number(l.line_seq)
                : null;

            const uniq_key = [
                source_db,
                fuente,
                sucursal,
                tipo_documento,
                numero_documento,
                codigo_producto,
                line_seq ?? "",
                fecha_hora || "",
            ].join("|");

            const r = await client.query(sql, [
                uniq_key,
                fuente,
                fecha_hora,
                tipo_documento,
                numero_documento,

                l.codigo_cliente ?? l.co_cli ?? null,
                l.nombre_cliente ?? null,
                l.codigo_vendedor ?? l.co_ven ?? null,
                l.vendedor ?? l.nombre_vendedor ?? null,
                sucursal,

                codigo_producto,
                line_seq,

                l.descripcion ?? l.des_art ?? null,
                l.barra_referencia ?? l.co_bar ?? l.co_art ?? null,
                l.marca_producto ?? null,
                l.categoria_mapeada ?? null,
                l.categoria_tipo ?? null,

                l.tasa ?? null,
                l.precio_bs ?? l.prec_vta ?? null,
                l.precio_usd ?? null,
                l.cantidad ?? null,
                l.total_bs ?? l.reng_neto ?? null,
                l.total_usd ?? null,

                JSON.stringify(l),
                extracted_at ? new Date(extracted_at) : new Date(),
            ]);

            if (r.rowCount === 1) inserted++;
        }

        await client.query("commit");
        res.json({ ok: true, inserted });
    } catch (e) {
        try {
            await client.query("rollback");
        } catch { }
        res.status(500).json({ ok: false, error: String(e?.message || e) });
    } finally {
        client.release();
    }
});

// --------------------
// Purchase lines
// payload: { source_db, extracted_at, lines: [] }
// writes to public.purchase_lines
// --------------------
app.post("/api/agent/purchase_lines", requireAuth, async (req, res) => {
    const { extracted_at, lines } = req.body || {};
    if (!Array.isArray(lines)) {
        return res.status(400).json({ ok: false, error: "lines must be array" });
    }

    const source_db = (req.body?.source_db || "UNKNOWN_DB").toString().trim();

    const client = await pool.connect();
    try {
        await client.query("begin");

        const sql = `
      insert into public.purchase_lines
      (uniq_key,
       fuente, fecha_hora, tipo_documento, numero_documento, sucursal,
       proveedor_codigo, proveedor_nombre,
       codigo_producto, line_seq,
       descripcion, cantidad,
       costo_bs, costo_usd,
       tasa_original, tasa_ref_dia, tasa_final, tasa_es_valida,
       status, origen, tasa_historica, total_costo_bs, total_costo_usd,
       raw, extracted_at)
      values
      ($1,
       $2,$3,$4,$5,$6,
       $7,$8,
       $9,$10,
       $11,$12,
       $13,$14,
       $15,$16,$17,$18,
       $19,$20,$21,$22,$23,
       $24::jsonb,$25)
      on conflict (uniq_key) do update set
        status = excluded.status,
        origen = excluded.origen,
        tasa_historica = excluded.tasa_historica,
        total_costo_bs = excluded.total_costo_bs,
        total_costo_usd = excluded.total_costo_usd,
        extracted_at = excluded.extracted_at,
        raw = excluded.raw
      returning id
    `;

        let inserted = 0;

        for (const l of lines) {
            const fuente = (l.fuente || l.source || "UNKNOWN").toString().trim();
            const fecha_hora = l.fecha_hora || l.fecha || null;

            const tipo_documento =
                ((l.tipo_documento || "UNKNOWN").toString().trim()) || "UNKNOWN";
            const numero_documento =
                ((l.numero_documento || "UNKNOWN").toString().trim()) || "UNKNOWN";

            const sucursal = (
                l.sucursal ||
                l.codigo_sucursal ||
                l.co_alma ||
                "UNKNOWN"
            )
                .toString()
                .trim();

            const codigo_producto =
                ((l.codigo_producto || l.co_art || "UNKNOWN").toString().trim()) ||
                "UNKNOWN";

            const line_seq = Number.isFinite(Number(l.line_seq))
                ? Number(l.line_seq)
                : null;

            const uniq_key = [
                source_db,
                fuente,
                sucursal,
                tipo_documento,
                numero_documento,
                codigo_producto,
                line_seq ?? "",
                fecha_hora || "",
            ].join("|");

            const r = await client.query(sql, [
                uniq_key,
                fuente,
                fecha_hora,
                tipo_documento,
                numero_documento,
                sucursal,

                l.proveedor_codigo ?? l.co_prov ?? l.codprov ?? null,
                l.proveedor_nombre ?? l.proveedor ?? null,

                codigo_producto,
                line_seq,

                l.descripcion ?? l.des_art ?? null,
                l.cantidad ?? null,

                l.costo_bs ?? l.costo ?? null,
                l.costo_usd ?? null,

                l.tasa_original ?? null,
                l.tasa_ref_dia ?? null,
                l.tasa_final ?? null,
                l.tasa_es_valida ?? null,

                l.status ?? null,
                l.origen ?? null,
                l.tasa_historica ?? null,
                l.total_costo_bs ?? null,
                l.total_costo_usd ?? null,

                JSON.stringify(l),
                extracted_at ? new Date(extracted_at) : new Date(),
            ]);

            if (r.rowCount === 1) inserted++;
        }

        await client.query("commit");
        res.json({ ok: true, inserted });
    } catch (e) {
        try {
            await client.query("rollback");
        } catch { }
        res.status(500).json({ ok: false, error: String(e?.message || e) });
    } finally {
        client.release();
    }
});

// --------------------
// Stock snapshot
// payload: { source_db, branch, warehouses:[], captured_at, rows:[{co_art,co_alma,stock,descripcion}] }
// writes to public.stock_snapshots + public.stock_snapshot_lines
// --------------------
app.post("/api/agent/stock_snapshot", requireAuth, async (req, res) => {
    const { branch, warehouses, captured_at, rows } = req.body || {};

    if (!branch || typeof branch !== "string") {
        return res.status(400).json({ ok: false, error: "branch is required" });
    }

    if (!Array.isArray(warehouses)) {
        return res.status(400).json({ ok: false, error: "warehouses must be array" });
    }

    if (!Array.isArray(rows)) {
        return res.status(400).json({ ok: false, error: "rows must be array" });
    }

    const client = await pool.connect();

    try {
        await client.query("begin");

        // HEADER (warehouses es text[])
        const headerSql = `
      insert into public.stock_snapshots
        (branch, captured_at, warehouses, rows_count)
      values
        ($1, $2, $3::text[], $4)
      returning id
    `;

        const capturedAt = captured_at ? new Date(captured_at) : new Date();

        // --- CLEANUP: dejar solo snapshots del día (por sucursal) ---
        await client.query(
            `   
            delete from public.stock_snapshots
            where branch = $1
            and captured_at < date_trunc('day', $2::timestamptz)
            `,
            [branch.trim(), capturedAt]
        );

        const header = await client.query(headerSql, [
            branch.trim(),
            capturedAt,
            warehouses,
            rows.length,
        ]);

        const snapshot_id = header.rows[0].id;

        // LINES (incluye descripcion)
        const lineSql = `
      insert into public.stock_snapshot_lines
        (snapshot_id, codigo_producto, codigo_almacen, stock, descripcion, modelo, ref, precio_usd, precio_bs, tasa_ref)
      values
        ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `;

        let inserted_lines = 0;

        // Debug: Log keys of first row to see what's actually arriving
        if (rows.length > 0) {
            try {
                const fs = require('fs');
                const path = require('path');
                fs.writeFileSync(path.join(__dirname, 'snapshot_debug.json'), JSON.stringify({
                    keys: Object.keys(rows[0]),
                    sample: rows[0]
                }, null, 2));
            } catch (e) { }
        }

        for (const r of rows) {
            const codigo_producto =
                ((r.co_art || r.codigo_producto || "").toString().trim()) || null;

            const codigo_almacen =
                ((r.co_alma || r.codigo_almacen || "").toString().trim()) || null;

            const descripcionRaw = r.descripcion || r.des_art || null;
            const descripcion =
                descripcionRaw !== null && descripcionRaw !== undefined
                    ? String(descripcionRaw).trim() || null
                    : null;

            const modeloRaw = r.modelo || null;
            const modelo =
                modeloRaw !== null && modeloRaw !== undefined
                    ? String(modeloRaw).trim() || null
                    : null;

            // Use || to prioritize any non-zero value across potential keys
            // Added fallbacks for Profit Plus common fields
            const precio_usd_num = Number(r.precio_usd || r.precioUsd || r.prec_vta1 || r.monto_vta1 || r.monto || 0);
            const precio_usd = Number.isFinite(precio_usd_num) ? precio_usd_num : 0;

            const precio_bs_num = Number(r.precio_bs || r.precioBs || r.montoadi1 || r.prec_vta1_bs || 0);
            const precio_bs = Number.isFinite(precio_bs_num) ? precio_bs_num : 0;

            const tasa_ref_num = Number(r.tasa_ref || r.tasaRef || r.montoadi5 || r.tasa || 0);
            const tasa_ref = Number.isFinite(tasa_ref_num) ? tasa_ref_num : 0;

            const refRaw = r.ref || null;
            const ref =
                refRaw !== null && refRaw !== undefined
                    ? String(refRaw).trim() || null
                    : null;

            const stock = Number(r.stock);

            if (!codigo_producto || !codigo_almacen || !Number.isFinite(stock)) {
                continue;
            }

            const rr = await client.query(lineSql, [
                snapshot_id,
                codigo_producto,
                codigo_almacen,
                stock,
                descripcion,
                modelo,
                ref,
                precio_usd,
                precio_bs,
                tasa_ref,
            ]);

            if (rr.rowCount === 1) inserted_lines++;
        }

        await client.query("commit");

        return res.json({
            ok: true,
            snapshot_id,
            inserted_lines,
            rows_in_payload: rows.length,
        });

    } catch (e) {
        try { await client.query("rollback"); } catch { }
        return res.status(500).json({ ok: false, error: String(e?.message || e) });
    } finally {
        client.release();
    }
});

// --------------------
// CxC lines (Accounts Receivable)
// payload: { source_db, extracted_at, lines: [] }
// writes to rg7_hist.cxc_lines
// --------------------
app.post("/api/agent/cxc_lines", requireAuth, async (req, res) => {
    const { extracted_at, lines } = req.body || {};
    if (!Array.isArray(lines)) {
        return res.status(400).json({ ok: false, error: "lines must be array" });
    }

    const source_db = (req.body?.source_db || "UNKNOWN_DB").toString().trim();

    const client = await pool.connect();
    try {
        await client.query("begin");

        const sql = `
      insert into rg7_hist.cxc_lines
      (uniq_key, fuente, sucursal, codigo_cliente, nombre_cliente,
       tipo_documento, numero_documento, fecha_emision, fecha_vencimiento,
       monto_total, saldo_pendiente, codigo_vendedor, raw, extracted_at)
      values
      ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
      on conflict (uniq_key) do update set
        saldo_pendiente = excluded.saldo_pendiente,
        extracted_at = excluded.extracted_at,
        raw = excluded.raw
      returning id
    `;

        let inserted = 0;

        for (const l of lines) {
            const tipo_doc = (l.tipo_documento || "UNKNOWN").toString().trim();
            const nro_doc = (l.numero_documento || "UNKNOWN").toString().trim();
            const sucursal = (l.sucursal || "UNKNOWN").toString().trim();

            const uniq_key = [
                source_db,
                sucursal,
                tipo_doc,
                nro_doc
            ].join("|");

            const r = await client.query(sql, [
                uniq_key,
                source_db,
                sucursal,
                l.codigo_cliente ?? null,
                l.nombre_cliente ?? null,
                tipo_doc,
                nro_doc,
                l.fecha_emision ?? null,
                l.fecha_vencimiento ?? null,
                l.monto_total ?? 0,
                l.saldo_pendiente ?? 0,
                l.codigo_vendedor ?? null,
                JSON.stringify(l),
                extracted_at ? new Date(extracted_at) : new Date(),
            ]);

            if (r.rowCount === 1) inserted++;
        }

        await client.query("commit");
        res.json({ ok: true, inserted });
    } catch (e) {
        try { await client.query("rollback"); } catch { }
        res.status(500).json({ ok: false, error: String(e?.message || e) });
    } finally {
        client.release();
    }
});

// --------------------
// Helpers
// --------------------
function genToken() {
  return "tdp_" + crypto.randomBytes(32).toString("hex");
}

function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

// --------------------
// Admin token auth middleware (replaces Supabase session)
// --------------------
function requireAdminToken(req, res, next) {
  const h = req.headers["authorization"] || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!ADMIN_API_TOKEN || token !== ADMIN_API_TOKEN) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  next();
}

// --------------------
// Mercatech: validate API token via PG
// --------------------
async function requireMercatechToken(req, res, next) {
  const h = req.headers["authorization"] || "";
  const raw = h.startsWith("Bearer ") ? h.slice(7) : h;
  if (!raw) return res.status(401).json({ ok: false, error: "missing token" });
  try {
    const hash = sha256(raw);
    const { rows } = await pool.query(
      "SELECT id, name FROM public.api_tokens WHERE token_hash = $1 AND active = true LIMIT 1",
      [hash]
    );
    if (rows.length === 0) return res.status(401).json({ ok: false, error: "invalid token" });
    const ip = req.headers['x-forwarded-for'] || req.connection?.remoteAddress || '';
    await pool.query(
      "UPDATE public.api_tokens SET last_used_at = NOW(), last_ip = $2 WHERE id = $1",
      [rows[0].id, ip || '']
    );
    req.mercatechClient = rows[0].name;
    next();
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
}

// --------------------
// API Tokens CRUD (via PostgreSQL direct)
// --------------------

// GET /api/agent/tokens — list all tokens
app.get("/api/agent/tokens", requireAdminToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, created_at, expires_at, last_used_at, last_ip, active, created_by FROM public.api_tokens ORDER BY created_at DESC"
    );
    res.json({ ok: true, tokens: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/agent/tokens — create new token
app.post("/api/agent/tokens", requireAdminToken, async (req, res) => {
  const { name, expires_in_days } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ ok: false, error: "name required" });
  try {
    const raw = genToken();
    const hash = sha256(raw);
    const expiresAt = parseInt(expires_in_days) > 0
      ? new Date(Date.now() + parseInt(expires_in_days) * 86400000).toISOString()
      : null;
    await pool.query(
      "INSERT INTO public.api_tokens (name, token_hash, expires_at) VALUES ($1, $2, $3)",
      [name.trim(), hash, expiresAt]
    );
    res.json({ ok: true, token: raw });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/agent/tokens/:id/regenerate
app.post("/api/agent/tokens/:id/regenerate", requireAdminToken, async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ ok: false, error: "invalid id" });
  try {
    const raw = genToken();
    const hash = sha256(raw);
    const { rowCount } = await pool.query(
      "UPDATE public.api_tokens SET token_hash = $2, last_used_at = NULL, last_ip = NULL WHERE id = $1",
      [id, hash]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "token not found" });
    res.json({ ok: true, token: raw });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/agent/tokens/:id/deactivate
app.post("/api/agent/tokens/:id/deactivate", requireAdminToken, async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ ok: false, error: "invalid id" });
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.api_tokens SET active = false WHERE id = $1",
      [id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "token not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/agent/tokens/:id/reactivate
app.post("/api/agent/tokens/:id/reactivate", requireAdminToken, async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ ok: false, error: "invalid id" });
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.api_tokens SET active = true WHERE id = $1",
      [id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "token not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// --------------------
// Mercatech: receive XML product update
// --------------------
app.post("/api/agent/mercatech/update", requireMercatechToken, async (req, res) => {
  let xml;
  if (req.is('xml') || req.is('text/xml')) {
    xml = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  } else {
    xml = req.body?.productos || '';
  }
  if (!xml || !xml.includes('<producto>')) {
    return res.status(400).json({ ok: false, error: "missing productos XML" });
  }
  const codeMatch = xml.match(/<codProducto>([^<]+)<\/codProducto>/);
  if (!codeMatch) return res.status(400).json({ ok: false, error: "missing codProducto in XML" });
  const codProducto = codeMatch[1].trim();
  const descMatch = xml.match(/<desProducto>([^<]*)<\/desProducto>/);
  const descripcion = descMatch ? descMatch[1].trim() : '';
  const priceMatch = xml.match(/<precioUSD>([^<]*)<\/precioUSD>/);
  const precioUSD = priceMatch ? parseFloat(priceMatch[1]) || 0 : 0;
  const qtyMatch = xml.match(/<cantidad>([^<]*)<\/cantidad>/);
  const cantidad = qtyMatch ? parseInt(qtyMatch[1]) || 0 : 0;
  const almacenes = [...xml.matchAll(/<almacen>\s*<code>([^<]+)<\/code>\s*<location>([^<]*)<\/location>\s*<qty>([^<]*)<\/qty>\s*<\/almacen>/g)];
  try {
    const { rows: existing } = await pool.query(
      "SELECT codigo_producto FROM public.products WHERE codigo_producto = $1 LIMIT 1",
      [codProducto]
    );
    const upsertData = { codigo_producto: codProducto, descripcion, precio_referencia: precioUSD };
    if (almacenes.length > 0) {
      for (const a of almacenes) {
        const code = a[1].trim();
        const qty = parseInt(a[3]) || 0;
        if (code === '002' || code === 'FURIA' || code === '1') upsertData.stock_boleita = qty;
        if (code === '8' || code === 'odoo' || code === '2') upsertData.stock_sabana_grande = qty;
      }
    }
    if (existing.length > 0) {
      await pool.query(
        "UPDATE public.products SET descripcion = $2, precio_referencia = $3, stock_boleita = $4, stock_sabana_grande = $5 WHERE codigo_producto = $1",
        [codProducto, upsertData.descripcion, upsertData.precio_referencia, upsertData.stock_boleita || 0, upsertData.stock_sabana_grande || 0]
      );
    } else {
      await pool.query(
        "INSERT INTO public.products (codigo_producto, descripcion, precio_referencia, stock_boleita, stock_sabana_grande) VALUES ($1, $2, $3, $4, $5)",
        [codProducto, upsertData.descripcion, upsertData.precio_referencia, upsertData.stock_boleita || 0, upsertData.stock_sabana_grande || 0]
      );
    }
    res.json({ ok: true, producto: codProducto, actualizado: existing.length > 0 });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Restaurant: Ingredients CRUD
// =============================================================================

// GET /api/restaurant/ingredients
app.get("/api/restaurant/ingredients", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const filter = req.query.filter || 'all';
    let sql = "SELECT * FROM public.restaurant_ingredients WHERE 1=1";
    const params = [];
    if (search) {
      sql += " AND (name ILIKE $" + (params.length + 1) + " OR code ILIKE $" + (params.length + 1) + ")";
      params.push(`%${search}%`);
    }
    if (filter === 'active') { sql += " AND is_active = true"; }
    else if (filter === 'inactive') { sql += " AND is_active = false"; }
    else if (filter === 'low_stock') { sql += " AND is_active = true AND stock <= min_stock"; }
    sql += " ORDER BY name ASC";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/restaurant/ingredients
app.post("/api/restaurant/ingredients", requireJwt, async (req, res) => {
  try {
    const { code, name, category, unit, cost, stock, min_stock } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const { rows } = await pool.query(
      `INSERT INTO public.restaurant_ingredients (code, name, category, unit, cost, stock, min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [code || '', name, category || '', unit || 'unidad', cost || 0, stock || 0, min_stock || 0]
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/restaurant/ingredients/:id
app.patch("/api/restaurant/ingredients/:id", requireJwt, async (req, res) => {
  try {
    const sets = [];
    const params = [];
    let idx = 0;
    for (const key of ['code', 'name', 'category', 'unit', 'cost', 'stock', 'min_stock', 'is_active']) {
      if (req.body[key] !== undefined) {
        idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]);
      }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.restaurant_ingredients SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/restaurant/ingredients/:id
app.delete("/api/restaurant/ingredients/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.restaurant_ingredients SET is_active = false WHERE id = $1 AND is_active = true",
      [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found or already inactive" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Restaurant: Recipes CRUD
// =============================================================================

// GET /api/restaurant/recipes
app.get("/api/restaurant/recipes", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const filter = req.query.filter || 'all';
    let sql = `SELECT r.*,
      COALESCE((SELECT SUM(COALESCE(ri.quantity, 0) * COALESCE(ri.cost_snapshot, i.cost, 0))
       FROM public.restaurant_recipe_items ri
       LEFT JOIN public.restaurant_ingredients i ON i.id = ri.ingredient_id
       WHERE ri.recipe_id = r.id), 0) AS calculated_cost,
      (SELECT COUNT(*) FROM public.restaurant_recipe_items WHERE recipe_id = r.id) AS ingredient_count
      FROM public.restaurant_recipes r WHERE 1=1`;
    const params = [];
    if (search) {
      sql += " AND (r.name ILIKE $" + (params.length + 1) + " OR r.code ILIKE $" + (params.length + 1) + " OR r.category ILIKE $" + (params.length + 1) + ")";
      params.push(`%${search}%`);
    }
    if (filter === 'active') { sql += " AND r.is_active = true"; }
    else if (filter === 'inactive') { sql += " AND r.is_active = false"; }
    sql += " ORDER BY r.name ASC";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/restaurant/recipes/:id
app.get("/api/restaurant/recipes/:id", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.* FROM public.restaurant_recipes r WHERE r.id = $1`, [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    const { rows: items } = await pool.query(
      `SELECT ri.*, i.name AS ingredient_name, i.code AS ingredient_code, i.unit AS ingredient_unit, i.cost AS ingredient_cost
       FROM public.restaurant_recipe_items ri
       LEFT JOIN public.restaurant_ingredients i ON i.id = ri.ingredient_id
       WHERE ri.recipe_id = $1 ORDER BY ri.created_at ASC`, [req.params.id]
    );
    res.json({ ok: true, data: { ...rows[0], items } });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/restaurant/recipes
app.post("/api/restaurant/recipes", requireJwt, async (req, res) => {
  try {
    const { code, name, category, description, preparation_time_minutes, portions, instructions, items } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `INSERT INTO public.restaurant_recipes (code, name, category, description, preparation_time_minutes, portions, instructions)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [code || '', name, category || '', description || '', preparation_time_minutes || null, portions || 1, instructions || '']
      );
      const recipe = rows[0];
      if (Array.isArray(items) && items.length > 0) {
        for (const item of items) {
          const { rows: ing } = await client.query("SELECT cost FROM public.restaurant_ingredients WHERE id = $1", [item.ingredient_id]);
          const cost_snapshot = ing.length > 0 ? ing[0].cost : 0;
          await client.query(
            `INSERT INTO public.restaurant_recipe_items (recipe_id, ingredient_id, quantity, unit, cost_snapshot) VALUES ($1, $2, $3, $4, $5)`,
            [recipe.id, item.ingredient_id, item.quantity, item.unit || 'unidad', cost_snapshot]
          );
        }
      }
      await client.query("COMMIT");
      res.json({ ok: true, data: recipe });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/restaurant/recipes/:id
app.patch("/api/restaurant/recipes/:id", requireJwt, async (req, res) => {
  try {
    const body = req.body;
    const { items, ...fields } = body;
    const fieldKeys = Object.keys(fields);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (fieldKeys.length > 0) {
        const sets = []; const params = []; let idx = 0;
        for (const key of fieldKeys) {
          if (body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(body[key]); }
        }
        idx++; params.push(req.params.id);
        await client.query(
          `UPDATE public.restaurant_recipes SET ${sets.join(', ')} WHERE id = $${idx}`, params
        );
      }
      if (Array.isArray(items)) {
        await client.query("DELETE FROM public.restaurant_recipe_items WHERE recipe_id = $1", [req.params.id]);
        for (const item of items) {
          const { rows: ing } = await client.query("SELECT cost FROM public.restaurant_ingredients WHERE id = $1", [item.ingredient_id]);
          const cost_snapshot = ing.length > 0 ? ing[0].cost : 0;
          await client.query(
            `INSERT INTO public.restaurant_recipe_items (recipe_id, ingredient_id, quantity, unit, cost_snapshot) VALUES ($1, $2, $3, $4, $5)`,
            [req.params.id, item.ingredient_id, item.quantity, item.unit || 'unidad', cost_snapshot]
          );
        }
      }
      await client.query("COMMIT");
      const { rows } = await client.query("SELECT * FROM public.restaurant_recipes WHERE id = $1", [req.params.id]);
      if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
      res.json({ ok: true, data: rows[0] });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/restaurant/recipes/:id — soft delete
app.delete("/api/restaurant/recipes/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.restaurant_recipes SET is_active = false WHERE id = $1 AND is_active = true", [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/restaurant/recipes/:id/items — add ingredient to recipe
app.post("/api/restaurant/recipes/:id/items", requireJwt, async (req, res) => {
  try {
    const { ingredient_id, quantity, unit } = req.body || {};
    if (!ingredient_id || !quantity) return res.status(400).json({ ok: false, error: "ingredient_id and quantity required" });
    // Snapshot the ingredient cost at time of adding
    const { rows: ing } = await pool.query("SELECT cost FROM public.restaurant_ingredients WHERE id = $1", [ingredient_id]);
    const cost_snapshot = ing.length > 0 ? ing[0].cost : 0;
    const { rows } = await pool.query(
      `INSERT INTO public.restaurant_recipe_items (recipe_id, ingredient_id, quantity, unit, cost_snapshot)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.params.id, ingredient_id, quantity, unit || 'unidad', cost_snapshot]
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/restaurant/recipe-items/:itemId
app.patch("/api/restaurant/recipe-items/:itemId", requireJwt, async (req, res) => {
  try {
    const sets = []; const params = []; let idx = 0;
    for (const key of ['quantity', 'unit', 'cost_snapshot']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.itemId);
    const { rows } = await pool.query(
      `UPDATE public.restaurant_recipe_items SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/restaurant/recipe-items/:itemId
app.delete("/api/restaurant/recipe-items/:itemId", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM public.restaurant_recipe_items WHERE id = $1", [req.params.itemId]);
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Restaurant: Inventory Products CRUD
// =============================================================================

app.get("/api/restaurant/inventory-products", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const filter = req.query.filter || 'all';
    let sql = "SELECT * FROM public.restaurant_inventory_products WHERE 1=1";
    const params = [];
    if (search) {
      sql += " AND (name ILIKE $" + (params.length + 1) + " OR code ILIKE $" + (params.length + 1) + " OR barcode ILIKE $" + (params.length + 1) + ")";
      params.push(`%${search}%`);
    }
    if (filter === 'active') { sql += " AND is_active = true"; }
    else if (filter === 'inactive') { sql += " AND is_active = false"; }
    else if (filter === 'low_stock') { sql += " AND is_active = true AND current_stock <= minimum_stock"; }
    sql += " ORDER BY name ASC";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post("/api/restaurant/inventory-products", requireJwt, async (req, res) => {
  try {
    const { code, barcode, name, category, unit, cost, sale_price, current_stock, minimum_stock, warehouse_id, supplier_id } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const { rows } = await pool.query(
      `INSERT INTO public.restaurant_inventory_products (code, barcode, name, category, unit, cost, sale_price, current_stock, minimum_stock, warehouse_id, supplier_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [code || null, barcode || '', name, category || '', unit || 'unidad', cost || 0, sale_price || 0, current_stock || 0, minimum_stock || 0, warehouse_id || null, supplier_id || null]
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    const msg = e?.constraint === 'restaurant_inventory_products_code_key' ? 'code already exists' : String(e?.message || e);
    res.status(400).json({ ok: false, error: msg });
  }
});

app.patch("/api/restaurant/inventory-products/:id", requireJwt, async (req, res) => {
  try {
    const sets = []; const params = []; let idx = 0;
    for (const key of ['code','barcode','name','category','unit','cost','sale_price','current_stock','minimum_stock','warehouse_id','supplier_id','is_active']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.restaurant_inventory_products SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.delete("/api/restaurant/inventory-products/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.restaurant_inventory_products SET is_active = false WHERE id = $1 AND is_active = true", [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Restaurant: Menu CRUD
// =============================================================================

// ————— Categories —————

app.get("/api/restaurant/menu/categories", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM public.restaurant_categories ORDER BY display_order ASC, name ASC");
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post("/api/restaurant/menu/categories", requireJwt, async (req, res) => {
  try {
    const { name, description, display_order } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const { rows } = await pool.query(
      "INSERT INTO public.restaurant_categories (name, description, display_order) VALUES ($1, $2, $3) RETURNING *",
      [name, description || '', display_order || 0]
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.patch("/api/restaurant/menu/categories/:id", requireJwt, async (req, res) => {
  try {
    const sets = []; const params = []; let idx = 0;
    for (const key of ['name','description','display_order','is_active']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.restaurant_categories SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.delete("/api/restaurant/menu/categories/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.restaurant_categories SET is_active = false WHERE id = $1 AND is_active = true", [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// ————— Menu Items —————

app.get("/api/restaurant/menu/items", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const cat = req.query.category || '';
    let sql = `SELECT mi.*, c.name AS category_name, r.name AS recipe_name,
      ip.name AS inv_product_name, ip.cost AS inv_product_cost, ip.sale_price AS inv_sale_price,
      CASE
        WHEN mi.item_type = 'inventory_product' THEN ip.cost
        ELSE COALESCE(mi.cost, (SELECT SUM(COALESCE(ri.quantity,0) * COALESCE(ri.cost_snapshot, i.cost, 0))
          FROM public.restaurant_recipe_items ri LEFT JOIN public.restaurant_ingredients i ON i.id = ri.ingredient_id
          WHERE ri.recipe_id = mi.recipe_id), 0)
      END AS calculated_cost
      FROM public.restaurant_menu_items mi
      LEFT JOIN public.restaurant_categories c ON c.id = mi.category_id
      LEFT JOIN public.restaurant_recipes r ON r.id = mi.recipe_id
      LEFT JOIN public.restaurant_inventory_products ip ON ip.id = mi.inventory_product_id
      WHERE 1=1`;
    const params = [];
    if (search) {
      sql += ` AND (mi.name ILIKE $${params.length + 1} OR mi.code ILIKE $${params.length + 1})`;
      params.push(`%${search}%`);
    }
    if (cat) { sql += ` AND mi.category_id = $${params.length + 1}`; params.push(cat); }
    sql += " ORDER BY mi.display_order ASC, mi.name ASC";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post("/api/restaurant/menu/items", requireJwt, async (req, res) => {
  try {
    const { category_id, item_type, recipe_id, inventory_product_id, code, name, description, price, cost, image_url, display_order } = req.body || {};
    if (!name || !category_id) return res.status(400).json({ ok: false, error: "name and category required" });
    const { rows } = await pool.query(
      `INSERT INTO public.restaurant_menu_items (category_id, item_type, recipe_id, inventory_product_id, code, name, description, price, cost, image_url, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [category_id, item_type || 'recipe', recipe_id || null, inventory_product_id || null, code || '', name, description || '', price || 0, cost || null, image_url || '', display_order || 0]
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.patch("/api/restaurant/menu/items/:id", requireJwt, async (req, res) => {
  try {
    const sets = []; const params = []; let idx = 0;
    for (const key of ['category_id','item_type','recipe_id','inventory_product_id','code','name','description','price','cost','margin_percent','image_url','is_available','is_active','display_order']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.restaurant_menu_items SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.delete("/api/restaurant/menu/items/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.restaurant_menu_items SET is_active = false WHERE id = $1 AND is_active = true", [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Inventory: Movements CRUD
// =============================================================================

const ENTRY_TYPES = ['compra', 'ajuste_positivo', 'transferencia_entrada', 'devolucion'];
const EXIT_TYPES = ['venta', 'ajuste_negativo', 'transferencia_salida', 'merma', 'vencimiento'];

function normalizeQuantity(movementType, qty) {
  const abs = Math.abs(Number(qty) || 0);
  if (ENTRY_TYPES.includes(movementType)) return abs;
  return -abs;
}

// Reusable inventory movement creator
async function createInventoryMovement(client, { item_type, item_id, movement_type, quantity, unit_cost, warehouse_id, reference_type, reference_id, notes, created_by, allow_negative }) {
  if (!['ingredient', 'inventory_product'].includes(item_type)) throw new Error("invalid item_type");
  if (![...ENTRY_TYPES, ...EXIT_TYPES].includes(movement_type)) throw new Error("invalid movement_type");

  let table, stockCol, costCol;
  if (item_type === 'ingredient') {
    table = 'public.restaurant_ingredients'; stockCol = 'stock'; costCol = 'cost';
  } else {
    table = 'public.restaurant_inventory_products'; stockCol = 'current_stock'; costCol = 'cost';
  }

  const { rows: itemRows } = await client.query(
    `SELECT ${stockCol} AS current_stock, ${costCol} AS cost FROM ${table} WHERE id = $1`, [item_id]
  );
  if (itemRows.length === 0) throw new Error("item not found");
  const item = itemRows[0];

  const signedQty = normalizeQuantity(movement_type, quantity);
  const absQty = Math.abs(signedQty);
  const newStock = Number(item.current_stock) + signedQty;
  if (newStock < 0 && !allow_negative) throw new Error(`stock insuficiente: tiene ${Number(item.current_stock).toFixed(2)}, necesita ${absQty.toFixed(2)}`);

  const finalCost = unit_cost !== undefined && unit_cost !== null && unit_cost !== '' ? Number(unit_cost) : (Number(item.cost) || 0);
  const totalCost = absQty * finalCost;

  const { rows: movRows } = await client.query(
    `INSERT INTO public.inventory_movements (item_type, item_id, movement_type, quantity, unit_cost, total_cost, reference_type, reference_id, warehouse_id, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [item_type, item_id, movement_type, signedQty, finalCost, totalCost, reference_type || null, reference_id || null, warehouse_id || null, notes || null, created_by]
  );

  await client.query(`UPDATE ${table} SET ${stockCol} = ${stockCol} + $1 WHERE id = $2`, [signedQty, item_id]);
  return movRows[0];
}

// GET /api/inventory/movements
app.get("/api/inventory/movements", requireJwt, async (req, res) => {
  try {
    let sql = `SELECT m.*,
      COALESCE(i.name, ip.name) AS item_name
      FROM public.inventory_movements m
      LEFT JOIN public.restaurant_ingredients i ON m.item_type = 'ingredient' AND m.item_id = i.id
      LEFT JOIN public.restaurant_inventory_products ip ON m.item_type = 'inventory_product' AND m.item_id = ip.id
      WHERE 1=1`;
    const params = [];
    for (const key of ['item_type', 'item_id', 'movement_type', 'warehouse_id']) {
      if (req.query[key]) { params.push(req.query[key]); sql += ` AND m.${key} = $${params.length}`; }
    }
    if (req.query.from) { params.push(req.query.from); sql += ` AND m.created_at >= $${params.length}`; }
    if (req.query.to) { params.push(req.query.to); sql += ` AND m.created_at <= $${params.length}`; }
    sql += " ORDER BY m.created_at DESC LIMIT 500";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/inventory/movements
app.post("/api/inventory/movements", requireJwt, async (req, res) => {
  const { item_type, item_id, movement_type, quantity, unit_cost, warehouse_id, reference_type, reference_id, notes, allow_negative } = req.body || {};
  if (!item_type || !item_id || !movement_type) {
    return res.status(400).json({ ok: false, error: "item_type, item_id, movement_type required" });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const movement = await createInventoryMovement(client, {
      item_type, item_id, movement_type, quantity, unit_cost, warehouse_id, reference_type, reference_id, notes, allow_negative,
      created_by: req.user.id,
    });
    await client.query("COMMIT");
    res.json({ ok: true, data: movement });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  } finally {
    client.release();
  }
});

// GET /api/inventory/movements/:id
app.get("/api/inventory/movements/:id", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT m.*,
        COALESCE(i.name, ip.name) AS item_name
       FROM public.inventory_movements m
       LEFT JOIN public.restaurant_ingredients i ON m.item_type = 'ingredient' AND m.item_id = i.id
       LEFT JOIN public.restaurant_inventory_products ip ON m.item_type = 'inventory_product' AND m.item_id = ip.id
       WHERE m.id = $1`, [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Purchases: Suppliers CRUD
// =============================================================================

app.get("/api/purchases/suppliers", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const filter = req.query.filter || 'all';
    let sql = "SELECT * FROM public.purchase_suppliers WHERE 1=1";
    const params = [];
    if (search) {
      sql += " AND (name ILIKE $" + (params.length + 1) + " OR code ILIKE $" + (params.length + 1) + " OR rif ILIKE $" + (params.length + 1) + ")";
      params.push(`%${search}%`);
    }
    if (filter === 'active') sql += " AND is_active = true";
    else if (filter === 'inactive') sql += " AND is_active = false";
    sql += " ORDER BY name ASC";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post("/api/purchases/suppliers", requireJwt, async (req, res) => {
  try {
    const { code, name, contact_person, phone, email, rif, address, payment_terms, lead_time_days, notes } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: "name required" });
    const { rows } = await pool.query(
      `INSERT INTO public.purchase_suppliers (code, name, contact_person, phone, email, rif, address, payment_terms, lead_time_days, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [code || null, name, contact_person || '', phone || '', email || '', rif || null, address || '', payment_terms || '', lead_time_days || null, notes || '']
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    const msg = e?.constraint === 'purchase_suppliers_code_key' ? 'code already exists' : String(e?.message || e);
    res.status(400).json({ ok: false, error: msg });
  }
});

app.patch("/api/purchases/suppliers/:id", requireJwt, async (req, res) => {
  try {
    const sets = []; const params = []; let idx = 0;
    for (const key of ['code','name','contact_person','phone','email','rif','address','payment_terms','lead_time_days','notes','is_active']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.purchase_suppliers SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.delete("/api/purchases/suppliers/:id", requireJwt, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE public.purchase_suppliers SET is_active = false WHERE id = $1 AND is_active = true", [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Purchases: Orders CRUD
// =============================================================================

// GET /api/purchases/orders
app.get("/api/purchases/orders", requireJwt, async (req, res) => {
  try {
    const search = req.query.search || '';
    const status = req.query.status || '';
    const approval = req.query.approval_status || '';
    let sql = `SELECT po.*, ps.name AS supplier_name, cw.name AS warehouse_name,
      (SELECT COUNT(*) FROM public.purchase_order_lines WHERE order_id = po.id) AS line_count
      FROM public.purchase_orders po
      LEFT JOIN public.purchase_suppliers ps ON ps.id = po.supplier_id
      LEFT JOIN public.company_warehouses cw ON cw.id = po.warehouse_id
      WHERE 1=1`;
    const params = [];
    if (search) {
      sql += ` AND (po.order_number ILIKE $${params.length + 1} OR ps.name ILIKE $${params.length + 1})`;
      params.push(`%${search}%`);
    }
    if (status) { sql += ` AND po.status = $${params.length + 1}`; params.push(status); }
    if (approval) { sql += ` AND po.approval_status = $${params.length + 1}`; params.push(approval); }
    sql += " ORDER BY po.created_at DESC LIMIT 100";
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/purchases/orders/:id
app.get("/api/purchases/orders/:id", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT po.*, ps.name AS supplier_name, ps.rif AS supplier_rif, ps.phone AS supplier_phone,
        cw.name AS warehouse_name,
        u_creator.email AS created_by_email
       FROM public.purchase_orders po
       LEFT JOIN public.purchase_suppliers ps ON ps.id = po.supplier_id
       LEFT JOIN public.company_warehouses cw ON cw.id = po.warehouse_id
       LEFT JOIN public.users u_creator ON u_creator.id = po.created_by
       WHERE po.id = $1`, [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    const { rows: lines } = await pool.query(
      `SELECT pol.*, COALESCE(i.name, ip.name) AS item_name
       FROM public.purchase_order_lines pol
       LEFT JOIN public.restaurant_ingredients i ON pol.item_type = 'ingredient' AND pol.item_id = i.id
       LEFT JOIN public.restaurant_inventory_products ip ON pol.item_type = 'inventory_product' AND pol.item_id = ip.id
       WHERE pol.order_id = $1 ORDER BY pol.created_at ASC`, [req.params.id]
    );
    res.json({ ok: true, data: { ...rows[0], lines } });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/purchases/orders
app.post("/api/purchases/orders", requireJwt, async (req, res) => {
  try {
    const { supplier_id, warehouse_id, expected_date, notes, items } = req.body || {};
    if (!supplier_id) return res.status(400).json({ ok: false, error: "supplier required" });
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ ok: false, error: "at least one item required" });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let subtotal = 0;
      const lineValues = [];
      for (const item of items) {
        const qty = Number(item.quantity_ordered) || 0;
        const cost = Number(item.unit_cost) || 0;
        const total = qty * cost;
        subtotal += total;
        lineValues.push({ ...item, quantity_ordered: qty, unit_cost: cost, total_line: total });
      }

      const { rows: orderRows } = await client.query(
        `INSERT INTO public.purchase_orders (supplier_id, warehouse_id, expected_date, notes, subtotal, total, created_by)
         VALUES ($1,$2,$3,$4,$5,$5,$6) RETURNING *`,
        [supplier_id, warehouse_id || null, expected_date || null, notes || '', subtotal, req.user.id]
      );
      const order = orderRows[0];

      for (const line of lineValues) {
        await client.query(
          `INSERT INTO public.purchase_order_lines (order_id, item_type, item_id, item_name, quantity_ordered, unit_cost, total_line)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [order.id, line.item_type, line.item_id, line.item_name || '', line.quantity_ordered, line.unit_cost, line.total_line]
        );
      }

      await client.query("COMMIT");
      const fullOrder = await pool.query(
        `SELECT po.*, ps.name AS supplier_name FROM public.purchase_orders po
         LEFT JOIN public.purchase_suppliers ps ON ps.id = po.supplier_id WHERE po.id = $1`, [order.id]
      );
      res.json({ ok: true, data: fullOrder.rows[0] });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/purchases/orders/:id
app.patch("/api/purchases/orders/:id", requireJwt, async (req, res) => {
  try {
    const { supplier_id, warehouse_id, expected_date, notes, items } = req.body || {};
    if (items) {
      // Full replace: recalculate totals from items
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        let subtotal = 0;
        await client.query("DELETE FROM public.purchase_order_lines WHERE order_id = $1", [req.params.id]);
        for (const item of items) {
          const qty = Number(item.quantity_ordered) || 0;
          const cost = Number(item.unit_cost) || 0;
          const total = qty * cost;
          subtotal += total;
          await client.query(
            `INSERT INTO public.purchase_order_lines (order_id, item_type, item_id, item_name, quantity_ordered, unit_cost, total_line)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [req.params.id, item.item_type, item.item_id, item.item_name || '', qty, cost, total]
          );
        }
        await client.query(
          `UPDATE public.purchase_orders SET subtotal = $1, total = $1 WHERE id = $2`,
          [subtotal, req.params.id]
        );
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    // Update fields
    const sets = []; const params = []; let idx = 0;
    for (const key of ['supplier_id', 'warehouse_id', 'expected_date', 'notes']) {
      if (req.body[key] !== undefined) { idx++; sets.push(`${key} = $${idx}`); params.push(req.body[key]); }
    }
    if (sets.length > 0) {
      idx++; params.push(req.params.id);
      await pool.query(`UPDATE public.purchase_orders SET ${sets.join(', ')} WHERE id = $${idx}`, params);
    }
    const { rows } = await pool.query("SELECT * FROM public.purchase_orders WHERE id = $1", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/purchases/orders/:id — cancel
app.delete("/api/purchases/orders/:id", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT status FROM public.purchase_orders WHERE id = $1", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    if (rows[0].status === 'received') return res.status(400).json({ ok: false, error: "cannot cancel received order" });
    await pool.query("UPDATE public.purchase_orders SET status = 'cancelled' WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/purchases/orders/:id/approve
app.post("/api/purchases/orders/:id/approve", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE public.purchase_orders SET approval_status = 'approved', approved_by = $1, approved_at = NOW()
       WHERE id = $2 AND approval_status = 'pending' RETURNING *`,
      [req.user.id, req.params.id]
    );
    if (rows.length === 0) return res.status(400).json({ ok: false, error: "order not found or already processed" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/purchases/orders/:id/reject
app.post("/api/purchases/orders/:id/reject", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE public.purchase_orders SET approval_status = 'rejected' WHERE id = $1 AND approval_status = 'pending' RETURNING *`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(400).json({ ok: false, error: "order not found or already processed" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/purchases/orders/:id/send
app.post("/api/purchases/orders/:id/send", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE public.purchase_orders SET status = 'sent' WHERE id = $1 AND approval_status = 'approved' AND status = 'draft' RETURNING *`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(400).json({ ok: false, error: "order must be approved first or already sent" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Purchases: Receptions CRUD
// =============================================================================

// GET /api/purchases/orders/:id/receivable-lines — líneas pendientes de recibir
app.get("/api/purchases/orders/:id/receivable-lines", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT pol.*, COALESCE(i.name, ip.name) AS item_name,
        (pol.quantity_ordered - pol.quantity_received) AS pending_qty
       FROM public.purchase_order_lines pol
       LEFT JOIN public.restaurant_ingredients i ON pol.item_type = 'ingredient' AND pol.item_id = i.id
       LEFT JOIN public.restaurant_inventory_products ip ON pol.item_type = 'inventory_product' AND pol.item_id = ip.id
       WHERE pol.order_id = $1 AND pol.quantity_received < pol.quantity_ordered
       ORDER BY pol.created_at ASC`, [req.params.id]
    );
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/purchases/receptions
app.get("/api/purchases/receptions", requireJwt, async (req, res) => {
  try {
    const sql = `SELECT r.*, ps.name AS supplier_name, cw.name AS warehouse_name,
      po.order_number AS po_number, u.email AS received_by_email
      FROM public.purchase_receptions r
      LEFT JOIN public.purchase_suppliers ps ON ps.id = r.supplier_id
      LEFT JOIN public.company_warehouses cw ON cw.id = r.warehouse_id
      LEFT JOIN public.purchase_orders po ON po.id = r.order_id
      LEFT JOIN public.users u ON u.id = r.received_by
      ORDER BY r.created_at DESC LIMIT 100`;
    const { rows } = await pool.query(sql);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/purchases/receptions/:id
app.get("/api/purchases/receptions/:id", requireJwt, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.*, ps.name AS supplier_name, cw.name AS warehouse_name, po.order_number AS po_number
       FROM public.purchase_receptions r
       LEFT JOIN public.purchase_suppliers ps ON ps.id = r.supplier_id
       LEFT JOIN public.company_warehouses cw ON cw.id = r.warehouse_id
       LEFT JOIN public.purchase_orders po ON po.id = r.order_id
       WHERE r.id = $1`, [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    const { rows: lines } = await pool.query(
      `SELECT rl.* FROM public.purchase_reception_lines rl WHERE rl.reception_id = $1 ORDER BY rl.created_at ASC`,
      [req.params.id]
    );
    res.json({ ok: true, data: { ...rows[0], lines } });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/purchases/receptions
app.post("/api/purchases/receptions", requireJwt, async (req, res) => {
  const { order_id, document_number, warehouse_id, notes, lines } = req.body || {};
  if (!order_id) return res.status(400).json({ ok: false, error: "order_id required" });
  if (!Array.isArray(lines) || lines.length === 0) return res.status(400).json({ ok: false, error: "at least one line required" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Validate order exists and is receivable
    const { rows: orderRows } = await client.query(
      "SELECT id, supplier_id, status FROM public.purchase_orders WHERE id = $1 FOR UPDATE",
      [order_id]
    );
    if (orderRows.length === 0) { await client.query("ROLLBACK"); return res.status(404).json({ ok: false, error: "order not found" }); }
    const order = orderRows[0];
    if (!['sent', 'partial'].includes(order.status)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ ok: false, error: `order status ${order.status} cannot receive` });
    }

    // Validate each line
    for (const line of lines) {
      const { rows: pol } = await client.query(
        "SELECT id, quantity_ordered, quantity_received, item_type, item_id, unit_cost FROM public.purchase_order_lines WHERE id = $1 AND order_id = $2",
        [line.order_line_id, order_id]
      );
      if (pol.length === 0) { await client.query("ROLLBACK"); return res.status(400).json({ ok: false, error: `line ${line.order_line_id} not found in order` }); }
      const pl = pol[0];
      const pending = Number(pl.quantity_ordered) - Number(pl.quantity_received);
      if (Number(line.quantity_received) > pending) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ok: false, error: `cannot receive more than pending (${pending}) for line ${pl.id}` });
      }
    }

    // Create reception
    const { rows: recRows } = await client.query(
      `INSERT INTO public.purchase_receptions (order_id, supplier_id, warehouse_id, document_number, notes, received_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [order_id, order.supplier_id, warehouse_id || null, document_number || '', notes || '', req.user.id]
    );
    const reception = recRows[0];

    // Process each line
    for (const line of lines) {
      const { rows: pol } = await client.query(
        "SELECT item_type, item_id, unit_cost FROM public.purchase_order_lines WHERE id = $1",
        [line.order_line_id]
      );
      const pl = pol[0];
      const qty = Number(line.quantity_received);
      const cost = Number(pl.unit_cost);
      const total = qty * cost;

      // Create inventory movement
      const movement = await createInventoryMovement(client, {
        item_type: pl.item_type,
        item_id: pl.item_id,
        movement_type: 'compra',
        quantity: qty,
        unit_cost: cost,
        warehouse_id: warehouse_id || null,
        reference_type: 'purchase_reception',
        reference_id: reception.id,
        notes: `Recepción ${reception.reception_number}`,
        created_by: req.user.id,
      });

      // Insert reception line
      await client.query(
        `INSERT INTO public.purchase_reception_lines (reception_id, order_line_id, item_type, item_id, item_name, quantity_received, unit_cost, total_line, movement_id)
         VALUES ($1,$2,$3,$4,'',$5,$6,$7,$8)`,
        [reception.id, line.order_line_id, pl.item_type, pl.item_id, qty, cost, total, movement.id]
      );

      // Update PO line received qty
      await client.query(
        "UPDATE public.purchase_order_lines SET quantity_received = quantity_received + $1 WHERE id = $2",
        [qty, line.order_line_id]
      );
    }

    // Recalculate order status
    const { rows: remaining } = await client.query(
      "SELECT COUNT(*) AS pending FROM public.purchase_order_lines WHERE order_id = $1 AND quantity_received < quantity_ordered",
      [order_id]
    );
    const newStatus = Number(remaining[0].pending) > 0 ? 'partial' : 'received';
    await client.query("UPDATE public.purchase_orders SET status = $1 WHERE id = $2", [newStatus, order_id]);

    await client.query("COMMIT");
    res.json({ ok: true, data: reception });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  } finally {
    client.release();
  }
});

// =============================================================================
// Support Module
// =============================================================================
const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const fs = require("fs");
const path = require("path");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function requireSupportAuth(req, res, next) {
  requireJwt(req, res, () => {
    req.canManage = req.user?.role === "admin" || req.user?.role === "manager" || req.user?.role === "soporte";
    next();
  });
}

// GET /api/support/tickets
app.get("/api/support/tickets", requireSupportAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const canManage = req.canManage;
    let sql, params;
    if (canManage) {
      sql = "SELECT * FROM public.v_support_tickets ORDER BY created_at DESC";
      params = [];
    } else {
      sql = "SELECT * FROM public.v_support_tickets WHERE user_id = $1 ORDER BY created_at DESC";
      params = [userId];
    }
    const { rows } = await pool.query(sql, params);
    res.json({ ok: true, tickets: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/support/tickets
app.post("/api/support/tickets", requireSupportAuth, async (req, res) => {
  try {
    const { title, description, priority, category, branch, image_url } = req.body || {};
    if (!title || !description) return res.status(400).json({ ok: false, error: "title and description required" });
    const { rows } = await pool.query(
      `INSERT INTO public.support_tickets (title, description, priority, category, branch, user_id, user_email, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [title, description, priority || 'medium', category || 'support', branch || null, req.user.id, req.user.email, image_url || null]
    );
    res.json({ ok: true, ticket: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/support/tickets/:id/messages
app.get("/api/support/tickets/:id/messages", requireSupportAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM public.support_messages WHERE ticket_id = $1 ORDER BY created_at ASC",
      [req.params.id]
    );
    res.json({ ok: true, messages: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/support/tickets/:id/messages
app.post("/api/support/tickets/:id/messages", requireSupportAuth, async (req, res) => {
  try {
    const { message, image_url } = req.body || {};
    if (!message) return res.status(400).json({ ok: false, error: "message required" });
    const { rows } = await pool.query(
      `INSERT INTO public.support_messages (ticket_id, sender_id, sender_email, message, image_url)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.params.id, req.user.id, req.user.email, message, image_url || null]
    );
    res.json({ ok: true, message: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/support/tickets/:id
app.patch("/api/support/tickets/:id", requireSupportAuth, async (req, res) => {
  try {
    const { status, priority, assigned_to } = req.body || {};
    const sets = [];
    const params = [];
    let idx = 0;
    if (status !== undefined) { idx++; sets.push(`status = $${idx}`); params.push(status); }
    if (priority !== undefined) { idx++; sets.push(`priority = $${idx}`); params.push(priority); }
    if (assigned_to !== undefined) { idx++; sets.push(`assigned_to = $${idx}`); params.push(assigned_to); }
    if (sets.length === 0) return res.status(400).json({ ok: false, error: "no fields to update" });
    idx++; params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.support_tickets SET ${sets.join(", ")} WHERE id = $${idx} RETURNING *`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "ticket not found" });
    res.json({ ok: true, ticket: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/support/upload — file upload (stores locally, returns URL)
app.post("/api/support/upload", requireSupportAuth, async (req, res) => {
  try {
    const { file_data, file_name } = req.body || {};
    if (!file_data) return res.status(400).json({ ok: false, error: "file_data required (base64)" });
    const ext = (file_name || "file.png").split(".").pop();
    const storedName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const buffer = Buffer.from(file_data, "base64");
    fs.writeFileSync(path.join(UPLOAD_DIR, storedName), buffer);
    res.json({ ok: true, url: `/uploads/${storedName}` });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// Serve uploaded files
app.use("/uploads", express.static(UPLOAD_DIR));

// =============================================================================
// Settings / Fiscal CRUD
// =============================================================================
const SETTINGS_TABLES = {
  company: 'company_settings',
  'fiscal-entities': 'fiscal_entities',
  branches: 'company_branches',
  warehouses: 'company_warehouses',
  'tax-rates': 'tax_rates',
  'document-sequences': 'document_sequences',
  'fiscal-providers': 'fiscal_printers_or_providers',
  'municipal-tax': 'municipal_tax_settings',
  'legal-permits': 'legal_permits',
  'national-taxes': 'national_tax_settings',
  'parafiscal-obligations': 'parafiscal_obligations',
  'compliance-calendar': 'compliance_calendar',
};

// GET /api/settings/:entity — list (or first row for company/singleton tables)
app.get("/api/settings/:entity", requireJwt, async (req, res) => {
  const table = SETTINGS_TABLES[req.params.entity];
  if (!table) return res.status(404).json({ ok: false, error: "unknown entity" });
  try {
    const { rows } = await pool.query(`SELECT * FROM public.${sanitizeIdent(table)} ORDER BY created_at DESC`);
    res.json({ ok: true, data: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/settings/:entity — create
app.post("/api/settings/:entity", requireJwt, async (req, res) => {
  const table = SETTINGS_TABLES[req.params.entity];
  if (!table) return res.status(404).json({ ok: false, error: "unknown entity" });
  try {
    const body = { ...req.body };
    // Handle is_default for fiscal_entities
    if (table === 'fiscal_entities' && body.is_default) {
      await pool.query('UPDATE public.fiscal_entities SET is_default = false WHERE is_default = true');
    }
    const cols = Object.keys(body);
    const safeCols = cols.map(c => sanitizeIdent(c)).filter(Boolean);
    const params = safeCols.map(c => body[cols.find(k => sanitizeIdent(k) === c) || c]);
    const placeholders = safeCols.map((_, i) => `$${i + 1}`);
    const { rows } = await pool.query(
      `INSERT INTO public.${sanitizeIdent(table)} (${safeCols.join(',')}) VALUES (${placeholders.join(',')}) RETURNING *`,
      params
    );
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/settings/:entity/:id — update
app.patch("/api/settings/:entity/:id", requireJwt, async (req, res) => {
  const table = SETTINGS_TABLES[req.params.entity];
  if (!table) return res.status(404).json({ ok: false, error: "unknown entity" });
  try {
    const body = { ...req.body };
    // Handle is_default for fiscal_entities
    if (table === 'fiscal_entities' && body.is_default) {
      await pool.query('UPDATE public.fiscal_entities SET is_default = false WHERE is_default = true');
    }
    const cols = Object.keys(body);
    const params = [];
    const sets = cols.map((c, i) => { params.push(body[c]); return `${sanitizeIdent(c)} = $${i + 1}`; });
    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE public.${sanitizeIdent(table)} SET ${sets.join(',')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true, data: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/settings/:entity/:id
app.delete("/api/settings/:entity/:id", requireJwt, async (req, res) => {
  const table = SETTINGS_TABLES[req.params.entity];
  if (!table) return res.status(404).json({ ok: false, error: "unknown entity" });
  try {
    const { rowCount } = await pool.query(`DELETE FROM public.${sanitizeIdent(table)} WHERE id = $1`, [req.params.id]);
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Generic Data Proxy (replaces Supabase .from() calls)
// =============================================================================

const DATA_TABLES_ALLOWED = [
  'accounts_payable', 'attendance_logs', 'bank_accounts', 'bank_initial_balances',
  'bank_statements', 'bank_statement_lines',
  'bank_transfers', 'banks', 'brands', 'cashea_installments', 'couriers', 'customers',
  'daily_rates', 'deliveries', 'delivery_zones', 'expense_recipients', 'expenses',
  'fordmac_config', 'income_lines', 'income_payments', 'incomes', 'inventory_movements',
  'payable_payments', 'physical_inventory', 'physical_inventory_lines', 'products',
  'purchase_lines', 'purchase_order_lines', 'purchase_orders', 'sellers',
  'stock_snapshot_lines', 'stock_snapshots', 'suppliers', 'support_messages',
  'support_tickets', 'sync_logs', 'transfer_drafts', 'transferencias_internas_v4',
  'user_roles', 'v_envios_nacionales', 'v_latest_stock_by_branch',
  'v_sales_filters', 'v_sales_lines', 'v_support_tickets', 'v_transferencias_final_v4',
  'vw_inventory_dashboard_stats', 'vw_inventory_top_discrepancias',
  'wa_conversations', 'wa_instances', 'wa_messages', 'wa_quick_replies',
];

function sanitizeIdent(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[^a-z0-9_]/gi, '');
}

// Tables that are NOT tenant-scoped (shared/global)
const GLOBAL_TABLES = ['users', 'api_tokens', 'roles', 'brands', 'product_brands', 'banks', 'tenants', 'tenant_users', 'tenant_invites'];

function isTenantScoped(table) {
  return !GLOBAL_TABLES.includes(table);
}

function requireDataAuth(req, res, next) {
  requireJwt(req, res, () => {
    // Extract tenant_id from header or JWT
    req.tenant_id = req.headers["x-tenant-id"] || req.user?.tenant_id || null;
    next();
  });
}

// GET /api/data/:table — list rows with filters
app.get("/api/data/:table", requireDataAuth, async (req, res) => {
  const { table } = req.params;
  if (!DATA_TABLES_ALLOWED.includes(table)) {
    return res.status(403).json({ ok: false, error: "table not allowed" });
  }

  try {
    const safeTable = sanitizeIdent(table);
    let selectCols = '*';
    if (req.query.select) {
      const cols = req.query.select.split(',').map(c => sanitizeIdent(c.trim())).filter(Boolean);
      if (cols.length > 0) selectCols = cols.join(', ');
    }

    let sql = `SELECT ${selectCols} FROM public.${safeTable}`;
    const params = [];
    const conditions = [];

    // Auto-inject tenant_id for tenant-scoped tables
    if (isTenantScoped(table) && req.tenant_id) {
      conditions.push(`tenant_id = $${params.length + 1}`);
      params.push(req.tenant_id);
    }

    const orderClauses = [];
    let limitVal = null;
    let offsetVal = null;
    let countExact = req.query.count === 'exact';

    for (const [key, value] of Object.entries(req.query)) {
      if (['select', 'order', 'limit', 'offset', 'single', 'count', 'range_start', 'range_end', 'id_col'].includes(key)) continue;

      if (key.startsWith('eq_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col) { conditions.push(`${col} = $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('neq_')) {
        const col = sanitizeIdent(key.slice(4));
        if (col) { conditions.push(`${col} != $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('in_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col && value) {
          const vals = value.split(',').map(v => v.trim()).filter(Boolean);
          if (vals.length > 0) {
            const placeholders = vals.map(v => { params.push(v); return `$${params.length}`; });
            conditions.push(`${col} IN (${placeholders.join(',')})`);
          }
        }
      } else if (key.startsWith('gt_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col) { conditions.push(`${col} > $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('gte_')) {
        const col = sanitizeIdent(key.slice(4));
        if (col) { conditions.push(`${col} >= $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('lt_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col) { conditions.push(`${col} < $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('lte_')) {
        const col = sanitizeIdent(key.slice(4));
        if (col) { conditions.push(`${col} <= $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('ilike_')) {
        const col = sanitizeIdent(key.slice(6));
        if (col) { conditions.push(`${col} ILIKE $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('is_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col) { conditions.push(`${col} IS ${value === 'null' ? 'NULL' : value}`); }
      } else if (key === 'or') {
        // Supabase-compatible or() parser
        // Format: "col1.op.val1,col2.op.val2,and(col3.op.val3,col4.op.val4)"
        const orParts = value.split(',');
        const orConditions = [];
        for (const part of orParts) {
          const andMatch = part.match(/^and\((.+)\)$/);
          if (andMatch) {
            const andParts = andMatch[1].split(',');
            const andConds = [];
            for (const ap of andParts) {
              const parsed = parseOrCondition(ap.trim());
              if (parsed) andConds.push(parsed);
            }
            if (andConds.length > 0) {
              orConditions.push(`(${andConds.join(' AND ')})`);
            }
          } else {
            const parsed = parseOrCondition(part.trim());
            if (parsed) orConditions.push(parsed);
          }
        }
        if (orConditions.length > 0) {
          conditions.push(`(${orConditions.join(' OR ')})`);
        }
      }
    }

    function parseOrCondition(expr) {
      const m = expr.match(/^([a-z_][a-z0-9_]*)\.(\w+)\.?(.*)$/i);
      if (!m) return null;
      const col = sanitizeIdent(m[1]);
      const op = m[2];
      const val = m[3] || '';
      if (!col) return null;
      if (op === 'eq') { params.push(val); return `${col} = $${params.length}`; }
      if (op === 'neq') { params.push(val); return `${col} != $${params.length}`; }
      if (op === 'gt') { params.push(val); return `${col} > $${params.length}`; }
      if (op === 'gte') { params.push(val); return `${col} >= $${params.length}`; }
      if (op === 'lt') { params.push(val); return `${col} < $${params.length}`; }
      if (op === 'lte') { params.push(val); return `${col} <= $${params.length}`; }
      if (op === 'ilike') { params.push(`%${val.replace(/%/g, '')}%`); return `${col} ILIKE $${params.length}`; }
      if (op === 'like') { params.push(`%${val.replace(/%/g, '')}%`); return `${col} LIKE $${params.length}`; }
      if (op === 'is') { return val === 'null' ? `${col} IS NULL` : (params.push(val), `${col} = $${params.length}`); }
      if (op === 'in') {
        const vals = val.split(',').map(v => v.trim()).filter(Boolean);
        if (vals.length === 0) return null;
        const phs = vals.map(v => { params.push(v); return `$${params.length}`; });
        return `${col} IN (${phs.join(',')})`;
      }
      return null;
    }

    if (req.query.order) {
      const parts = Array.isArray(req.query.order) ? req.query.order : [req.query.order];
      for (const o of parts) {
        const [col, dir] = o.split('.');
        const sc = sanitizeIdent(col);
        if (sc) orderClauses.push(`${sc} ${dir === 'desc' ? 'DESC' : 'ASC'}`);
      }
    }

    if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
    if (orderClauses.length > 0) sql += ' ORDER BY ' + orderClauses.join(', ');

    if (req.query.limit) limitVal = parseInt(req.query.limit);
    if (req.query.range_start && req.query.range_end) {
      const start = parseInt(req.query.range_start);
      const end = parseInt(req.query.range_end);
      limitVal = end - start + 1;
      offsetVal = start;
    }
    if (req.query.offset) offsetVal = parseInt(req.query.offset);
    if (limitVal) sql += ` LIMIT ${limitVal}`;
    if (offsetVal) sql += ` OFFSET ${offsetVal}`;

    let count = null;
    if (countExact) {
      const countSql = `SELECT COUNT(*) FROM public.${safeTable}${conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : ''}`;
      const countResult = await pool.query(countSql, params);
      count = parseInt(countResult.rows[0].count);
    }

    const { rows } = await pool.query(sql, params);

    if (req.query.single === 'true') {
      return res.json({ ok: true, data: rows[0] || null });
    }

    const result = { ok: true, data: rows };
    if (count !== null) result.count = count;
    res.json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/data/:table — insert row(s)
app.post("/api/data/:table", requireDataAuth, async (req, res) => {
  const { table } = req.params;
  if (!DATA_TABLES_ALLOWED.includes(table)) {
    return res.status(403).json({ ok: false, error: "table not allowed" });
  }

  try {
    const safeTable = sanitizeIdent(table);
    const body = req.body;
    const isArray = Array.isArray(body);
    const rows = isArray ? body : [body];

    if (rows.length === 0) return res.status(400).json({ ok: false, error: "empty body" });

    // Auto-inject tenant_id for tenant-scoped tables
    if (isTenantScoped(table) && req.tenant_id) {
      rows.forEach(r => { if (!r.tenant_id) r.tenant_id = req.tenant_id; });
    }

    const cols = Object.keys(rows[0]);
    const safeCols = cols.map(c => sanitizeIdent(c)).filter(Boolean);

    const allParams = [];
    const valuePlaceholders = rows.map(row => {
      return '(' + safeCols.map((c, i) => {
        allParams.push(row[cols[i]]);
        return `$${allParams.length}`;
      }).join(',') + ')';
    });

    let sql = `INSERT INTO public.${safeTable} (${safeCols.join(',')}) VALUES ${valuePlaceholders.join(',')}`;
    if (req.query.on_conflict) {
      const conflictCol = sanitizeIdent(req.query.on_conflict);
      if (conflictCol) sql += ` ON CONFLICT (${conflictCol}) DO UPDATE SET ${safeCols.filter(c => c !== conflictCol).map(c => `${c} = EXCLUDED.${c}`).join(',')}`;
    }
    if (req.query.select === 'true' || req.query.returning) {
      sql += ' RETURNING *';
    }

    const { rows: inserted } = await pool.query(sql, allParams);
    res.json({ ok: true, data: isArray ? inserted : (inserted[0] || rows[0]) });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// PATCH /api/data/:table/:id — update row by id
app.patch("/api/data/:table/:id", requireDataAuth, async (req, res) => {
  const { table, id } = req.params;
  if (!DATA_TABLES_ALLOWED.includes(table)) {
    return res.status(403).json({ ok: false, error: "table not allowed" });
  }

  try {
    const safeTable = sanitizeIdent(table);
    const idCol = sanitizeIdent(req.query.id_col || 'id');
    if (!idCol) return res.status(400).json({ ok: false, error: "invalid id_col" });

    const body = req.body;
    const cols = Object.keys(body);
    if (cols.length === 0) return res.status(400).json({ ok: false, error: "empty body" });

    const params = [];
    const setClauses = cols.map(c => {
      const sc = sanitizeIdent(c);
      params.push(body[c]);
      return `${sc} = $${params.length}`;
    });
    params.push(id);

    let whereClause = `${idCol} = $${params.length}`;
    if (isTenantScoped(table) && req.tenant_id) {
      params.push(req.tenant_id);
      whereClause += ` AND tenant_id = $${params.length}`;
    }

    const sql = `UPDATE public.${safeTable} SET ${setClauses.join(',')} WHERE ${whereClause} RETURNING *`;
    const { rows: updated } = await pool.query(sql, params);
    res.json({ ok: true, data: updated[0] || null });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/data/:table/:id — delete row by id
app.delete("/api/data/:table/:id", requireDataAuth, async (req, res) => {
  const { table, id } = req.params;
  if (!DATA_TABLES_ALLOWED.includes(table)) {
    return res.status(403).json({ ok: false, error: "table not allowed" });
  }

  try {
    const safeTable = sanitizeIdent(table);
    const idCol = sanitizeIdent(req.query.id_col || 'id');
    if (!idCol) return res.status(400).json({ ok: false, error: "invalid id_col" });

    const delParams = [id];
    let delWhere = `${idCol} = $1`;
    if (isTenantScoped(table) && req.tenant_id) {
      delParams.push(req.tenant_id);
      delWhere += ` AND tenant_id = $${delParams.length}`;
    }

    const { rowCount } = await pool.query(
      `DELETE FROM public.${safeTable} WHERE ${delWhere}`,
      delParams
    );
    res.json({ ok: true, deleted: rowCount });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/data/:table/query — generic update/delete with filters (for chained Supabase-style calls)
app.post("/api/data/:table/query", requireJwt, async (req, res) => {
  const { table } = req.params;
  if (!DATA_TABLES_ALLOWED.includes(table)) {
    return res.status(403).json({ ok: false, error: "table not allowed" });
  }
  try {
    const safeTable = sanitizeIdent(table);
    const { action, filters, data } = req.body || {};
    if (!action || !filters) return res.status(400).json({ ok: false, error: "action and filters required" });

    const conditions = [];
    const params = [];
    for (const [key, value] of Object.entries(filters)) {
      if (key === 'or') {
        const orParts = String(value).split(',');
        const orConditions = [];
        for (const part of orParts) {
          const andMatch = part.match(/^and\((.+)\)$/);
          if (andMatch) {
            const andParts = andMatch[1].split(',');
            const andConds = [];
            for (const ap of andParts) {
              const parsed = parseOrCondition(ap.trim());
              if (parsed) andConds.push(parsed);
            }
            if (andConds.length > 0) orConditions.push(`(${andConds.join(' AND ')})`);
          } else {
            const parsed = parseOrCondition(part.trim());
            if (parsed) orConditions.push(parsed);
          }
        }
        if (orConditions.length > 0) conditions.push(`(${orConditions.join(' OR ')})`);
      } else if (key.startsWith('eq_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col) { conditions.push(`${col} = $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('neq_')) {
        const col = sanitizeIdent(key.slice(4));
        if (col) { conditions.push(`${col} != $${params.length + 1}`); params.push(value); }
      } else if (key.startsWith('in_')) {
        const col = sanitizeIdent(key.slice(3));
        if (col && value) {
          const vals = String(value).split(',').map(v => v.trim()).filter(Boolean);
          if (vals.length > 0) {
            const phs = vals.map(v => { params.push(v); return `$${params.length}`; });
            conditions.push(`${col} IN (${phs.join(',')})`);
          }
        }
      } else if (key.startsWith('ilike_')) {
        const col = sanitizeIdent(key.slice(6));
        if (col) { conditions.push(`${col} ILIKE $${params.length + 1}`); params.push(value); }
      }
    }

    // Auto-inject tenant_id for tenant-scoped tables
    if (isTenantScoped(table) && req.tenant_id) {
      conditions.push(`tenant_id = $${params.length + 1}`);
      params.push(req.tenant_id);
    }

    if (conditions.length === 0) return res.status(400).json({ ok: false, error: "no filters provided" });
    const whereClause = conditions.join(' AND ');

    if (action === 'update' && data) {
      const setCols = Object.keys(data);
      const setClauses = setCols.map((c, i) => { params.push(data[c]); return `${sanitizeIdent(c)} = $${params.length}`; });
      const sql = `UPDATE public.${safeTable} SET ${setClauses.join(',')} WHERE ${whereClause} RETURNING *`;
      const { rows } = await pool.query(sql, params);
      return res.json({ ok: true, data: rows });
    }

    if (action === 'delete') {
      const sql = `DELETE FROM public.${safeTable} WHERE ${whereClause} RETURNING id`;
      const { rows } = await pool.query(sql, params);
      return res.json({ ok: true, deleted: rows.length });
    }

    return res.status(400).json({ ok: false, error: "unknown action" });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Bank Statement Import (CSV/Excel upload for bank reconciliation)
// =============================================================================

// POST /api/bank-statements/preview — Upload file, parse, return preview
app.post("/api/bank-statements/preview", requireDataAuth, importUpload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: "No file uploaded" });
    const bankAccountId = req.body.bank_account_id;
    if (!bankAccountId) return res.status(400).json({ ok: false, error: "bank_account_id required" });

    // Verify account exists and belongs to tenant
    const { rows: accounts } = await pool.query(
      `SELECT ba.id, ba.bank_code, ba.reference, b.name as bank_name
       FROM public.bank_accounts ba
       JOIN public.banks b ON b.code = ba.bank_code
       WHERE ba.id = $1 AND ba.tenant_id = $2`,
      [bankAccountId, req.tenant_id]
    );
    if (accounts.length === 0) return res.status(404).json({ ok: false, error: "Bank account not found" });

    const rawRows = parseUploadedFile(req.file);
    if (rawRows.length === 0) return res.status(400).json({ ok: false, error: "File is empty" });

    // Smart column detection for bank statements
    const colPatterns = {
      date: /^(fecha|date|fec|trans_date|transaction_date|fecha_operacion|fecha_transaccion)$/i,
      description: /^(descripcion|description|desc|concepto|concept|detalle|memo|detail|glosa)$/i,
      reference: /^(referencia|reference|ref|nro_doc|documento|comprobante|nro_operacion)$/i,
      debit: /^(debe|debito|debit|cargos|cargo|debitos|draw|withdrawal)$/i,
      credit: /^(haber|credito|credit|abonos|abono|credits|deposit|deposito)$/i,
      amount: /^(monto|amount|importe|total|valor)$/i,
      balance: /^(saldo|balance|disponible|available)$/i,
      number: /^(nro|num|numero|number|#|linea)$/i,
    };

    const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
    const colMap = {};
    for (const h of headers) {
      const normalized = h.toLowerCase().trim().replace(/[\s]/g, "_");
      for (const [field, pattern] of Object.entries(colPatterns)) {
        if (pattern.test(normalized) && !colMap[field]) {
          colMap[field] = h;
          break;
        }
      }
    }

    // If no amount column found but there are separate debit/credit, use them
    // If only 'amount' found, try to determine sign from context
    let parsedLines = [];
    let totalCredits = 0;
    let totalDebits = 0;
    let balance = 0;

    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i];
      const dateRaw = colMap.date ? row[colMap.date] : "";
      const desc = colMap.description ? row[colMap.description] : "";
      const ref = colMap.reference ? row[colMap.reference] : "";
      const lineNum = colMap.number ? parseInt(String(row[colMap.number]).replace(/[^\d]/g, "")) : i + 1;

      // Parse date
      let txDate = null;
      if (dateRaw) {
        // Try common date formats
        const d = String(dateRaw).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(d)) txDate = d.slice(0, 10);
        else if (/^\d{2}\/\d{2}\/\d{4}$/.test(d)) {
          const [mm, dd, yyyy] = d.split("/");
          txDate = `${yyyy}-${mm}-${dd}`;
        } else if (/^\d{2}-\d{2}-\d{4}$/.test(d)) {
          const [dd, mm, yyyy] = d.split("-");
          txDate = `${yyyy}-${mm}-${dd}`;
        } else {
          const parsed = new Date(d);
          if (!isNaN(parsed.getTime())) txDate = parsed.toISOString().slice(0, 10);
        }
      }

      let debit = 0;
      let credit = 0;

      if (colMap.debit && colMap.credit) {
        debit = parseFloat(String(row[colMap.debit] || "0").replace(/[^\d.-]/g, "")) || 0;
        credit = parseFloat(String(row[colMap.credit] || "0").replace(/[^\d.-]/g, "")) || 0;
      } else if (colMap.amount) {
        const amount = parseFloat(String(row[colMap.amount] || "0").replace(/[^\d.-]/g, "")) || 0;
        if (amount < 0) debit = Math.abs(amount);
        else credit = amount;
      }

      const rowBalance = colMap.balance ? parseFloat(String(row[colMap.balance] || "0").replace(/[^\d.-]/g, "")) || 0 : 0;

      totalCredits += credit;
      totalDebits += debit;
      balance = rowBalance || balance;

      if (txDate) {
        parsedLines.push({
          line_number: lineNum,
          transaction_date: txDate,
          description: String(desc || "").trim(),
          reference: String(ref || "").trim(),
          debit,
          credit,
          balance: rowBalance || null,
          raw_data: row,
        });
      }
    }

    const account = accounts[0];
    res.json({
      ok: true,
      filename: req.file.originalname,
      bank_account: { id: account.id, bank_name: account.bank_name, reference: account.reference },
      total_lines: parsedLines.length,
      column_map: colMap,
      total_credits: Math.round(totalCredits * 100) / 100,
      total_debits: Math.round(totalDebits * 100) / 100,
      closing_balance: balance,
      lines: parsedLines.slice(0, 200),
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/bank-statements/confirm — Store parsed statement in DB
app.post("/api/bank-statements/confirm", requireDataAuth, async (req, res) => {
  try {
    const { bank_account_id, filename, lines, closing_balance } = req.body || {};
    if (!bank_account_id || !lines || !Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ ok: false, error: "bank_account_id and lines[] required" });
    }

    const tenantId = req.tenant_id;
    const totalCredits = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);
    const totalDebits = lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0);

    // Create statement header
    const { rows: stmt } = await pool.query(
      `INSERT INTO public.bank_statements
        (tenant_id, bank_account_id, filename, uploaded_by, total_credits, total_debits, line_count, closing_balance)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [tenantId, bank_account_id, filename || "unknown.csv", req.user.email, totalCredits, totalDebits, lines.length, closing_balance || 0]
    );

    const statementId = stmt[0].id;

    // Insert lines in batches of 50
    for (let i = 0; i < lines.length; i += 50) {
      const batch = lines.slice(i, i + 50);
      const values = [];
      const placeholders = [];
      let idx = 0;
      for (const line of batch) {
        idx++; placeholders.push(`($${idx}, $${idx + 1}, $${idx + 2}, $${idx + 3}, $${idx + 4}, $${idx + 5}, $${idx + 6}, $${idx + 7}, $${idx + 8}, $${idx + 9})`);
        values.push(
          statementId, tenantId, line.line_number || 0,
          line.transaction_date, line.description || "", line.reference || null,
          line.debit || 0, line.credit || 0, line.balance || null,
          JSON.stringify(line.raw_data || {})
        );
        idx += 9;
      }
      await pool.query(
        `INSERT INTO public.bank_statement_lines
          (statement_id, tenant_id, line_number, transaction_date, description, reference, debit, credit, balance, raw_data)
         VALUES ${placeholders.join(", ")}`,
        values
      );
    }

    res.json({ ok: true, statement: stmt[0], imported_lines: lines.length });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/bank-statements — list statements for tenant
app.get("/api/bank-statements", requireDataAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT bs.*, ba.reference as account_reference, b.name as bank_name
       FROM public.bank_statements bs
       JOIN public.bank_accounts ba ON ba.id = bs.bank_account_id
       JOIN public.banks b ON b.code = ba.bank_code
       WHERE bs.tenant_id = $1
       ORDER BY bs.created_at DESC
       LIMIT 50`,
      [req.tenant_id]
    );
    res.json({ ok: true, statements: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/bank-statements/:id/lines — list lines for a statement
app.get("/api/bank-statements/:id/lines", requireDataAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM public.bank_statement_lines
       WHERE statement_id = $1 AND tenant_id = $2
       ORDER BY line_number ASC, transaction_date ASC`,
      [req.params.id, req.tenant_id]
    );
    res.json({ ok: true, lines: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// DELETE /api/bank-statements/:id — delete statement and its lines
app.delete("/api/bank-statements/:id", requireDataAuth, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM public.bank_statements WHERE id = $1 AND tenant_id = $2",
      [req.params.id, req.tenant_id]
    );
    if (rowCount === 0) return res.status(404).json({ ok: false, error: "not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Bank Statement Conciliation (auto-match + manual match)
// =============================================================================

// GET /api/bank-statements/:id/stats — reconciliation statistics for a statement
app.get("/api/bank-statements/:id/stats", requireDataAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE reconciled)::int AS reconciled,
         COUNT(*) FILTER (WHERE NOT reconciled AND credit > 0)::int AS unreconciled_credits,
         COUNT(*) FILTER (WHERE NOT reconciled AND debit > 0)::int AS unreconciled_debits,
         COALESCE(SUM(credit) FILTER (WHERE NOT reconciled), 0) AS unreconciled_credit_total,
         COALESCE(SUM(debit) FILTER (WHERE NOT reconciled), 0) AS unreconciled_debit_total
       FROM public.bank_statement_lines
       WHERE statement_id = $1 AND tenant_id = $2`,
      [req.params.id, req.tenant_id]
    );
    res.json({ ok: true, stats: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/bank-statements/:id/auto-match — automatically match bank lines to internal records
// Rules:
//   - Credit lines (money IN) → match income_payments by amount + bank_account_id + date (±3 days)
//   - Debit lines (money OUT) → match expenses by amount + bank_account_id + date (±3 days)
app.post("/api/bank-statements/:id/auto-match", requireDataAuth, async (req, res) => {
  try {
    const stmtId = req.params.id;
    const tenantId = req.tenant_id;

    // Verify statement exists and belongs to tenant
    const { rows: stmtRows } = await pool.query(
      "SELECT id, bank_account_id FROM public.bank_statements WHERE id = $1 AND tenant_id = $2",
      [stmtId, tenantId]
    );
    if (stmtRows.length === 0) return res.status(404).json({ ok: false, error: "Statement not found" });
    const bankAccountId = stmtRows[0].bank_account_id;

    // Get unmatched credit lines (money IN)
    const { rows: creditLines } = await pool.query(
      `SELECT id, transaction_date, credit, reference, description
       FROM public.bank_statement_lines
       WHERE statement_id = $1 AND tenant_id = $2 AND NOT reconciled AND credit > 0
       ORDER BY transaction_date, credit`,
      [stmtId, tenantId]
    );

    // Get unmatched debit lines (money OUT)
    const { rows: debitLines } = await pool.query(
      `SELECT id, transaction_date, debit, reference, description
       FROM public.bank_statement_lines
       WHERE statement_id = $1 AND tenant_id = $2 AND NOT reconciled AND debit > 0
       ORDER BY transaction_date, debit`,
      [stmtId, tenantId]
    );

    // Get candidate income_payments for this bank account
    const { rows: incomeCandidates } = await pool.query(
      `SELECT ip.id, ip.amount, ip.created_at::date AS tx_date, ip.bank_account_id
       FROM public.income_payments ip
       WHERE ip.bank_account_id = $1
         AND ip.tenant_id = $2
         AND NOT EXISTS (
           SELECT 1 FROM public.bank_statement_lines bsl
           WHERE bsl.reconciled_table = 'income_payments' AND bsl.reconciled_id = ip.id
         )`,
      [bankAccountId, tenantId]
    );

    // Get candidate expenses for this bank account
    const { rows: expenseCandidates } = await pool.query(
      `SELECT e.id, e.amount, e.created_at::date AS tx_date, e.bank_account_id
       FROM public.expenses e
       WHERE e.bank_account_id = $1
         AND e.tenant_id = $2
         AND NOT EXISTS (
           SELECT 1 FROM public.bank_statement_lines bsl
           WHERE bsl.reconciled_table = 'expenses' AND bsl.reconciled_id = e.id
         )`,
      [bankAccountId, tenantId]
    );

    const DATE_TOLERANCE = 3; // days
    let matched = 0;
    const matchedIds = []; // ids of lines that got matched

    // Match credit lines → income_payments
    for (const line of creditLines) {
      const best = incomeCandidates.find((c) => {
        const diff = Math.abs(
          (new Date(c.tx_date).getTime() - new Date(line.transaction_date).getTime()) / 86400000
        );
        return diff <= DATE_TOLERANCE && Math.abs(c.amount - line.credit) < 0.01;
      });
      if (best) {
        await pool.query(
          `UPDATE public.bank_statement_lines
           SET reconciled = true, reconciled_table = 'income_payments', reconciled_id = $1, reconciled_at = now()
           WHERE id = $2`,
          [best.id, line.id]
        );
        // Remove from candidates so it's not matched again
        incomeCandidates.splice(incomeCandidates.indexOf(best), 1);
        matched++;
        matchedIds.push(line.id);
      }
    }

    // Match debit lines → expenses
    for (const line of debitLines) {
      const best = expenseCandidates.find((c) => {
        const diff = Math.abs(
          (new Date(c.tx_date).getTime() - new Date(line.transaction_date).getTime()) / 86400000
        );
        return diff <= DATE_TOLERANCE && Math.abs(c.amount - line.debit) < 0.01;
      });
      if (best) {
        await pool.query(
          `UPDATE public.bank_statement_lines
           SET reconciled = true, reconciled_table = 'expenses', reconciled_id = $1, reconciled_at = now()
           WHERE id = $2`,
          [best.id, line.id]
        );
        expenseCandidates.splice(expenseCandidates.indexOf(best), 1);
        matched++;
        matchedIds.push(line.id);
      }
    }

    res.json({ ok: true, matched, unmatched: creditLines.length + debitLines.length - matched });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/bank-statements/manual-match — manually match one bank line to an internal record
app.post("/api/bank-statements/manual-match", requireDataAuth, async (req, res) => {
  try {
    const { line_id, table_name, record_id } = req.body || {};
    if (!line_id || !table_name || !record_id) {
      return res.status(400).json({ ok: false, error: "line_id, table_name, record_id required" });
    }
    if (!["income_payments", "expenses"].includes(table_name)) {
      return res.status(400).json({ ok: false, error: "table_name must be income_payments or expenses" });
    }

    // Verify line exists and belongs to tenant
    const { rows: lines } = await pool.query(
      "SELECT id FROM public.bank_statement_lines WHERE id = $1 AND tenant_id = $2",
      [line_id, req.tenant_id]
    );
    if (lines.length === 0) return res.status(404).json({ ok: false, error: "Line not found" });

    // Verify the record exists in the target table
    const { rows: recs } = await pool.query(
      `SELECT id FROM public.${table_name} WHERE id = $1 AND tenant_id = $2`,
      [record_id, req.tenant_id]
    );
    if (recs.length === 0) return res.status(404).json({ ok: false, error: "Record not found" });

    await pool.query(
      `UPDATE public.bank_statement_lines
       SET reconciled = true, reconciled_table = $1, reconciled_id = $2, reconciled_at = now()
       WHERE id = $3`,
      [table_name, record_id, line_id]
    );

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/bank-statements/unmatch — undo a reconciliation for one or more lines
app.post("/api/bank-statements/unmatch", requireDataAuth, async (req, res) => {
  try {
    const { line_ids } = req.body || {};
    if (!line_ids || !Array.isArray(line_ids) || line_ids.length === 0) {
      return res.status(400).json({ ok: false, error: "line_ids[] required" });
    }

    const { rowCount } = await pool.query(
      `UPDATE public.bank_statement_lines
       SET reconciled = false, reconciled_table = NULL, reconciled_id = NULL, reconciled_at = NULL
       WHERE id = ANY($1) AND tenant_id = $2 AND reconciled`,
      [line_ids, req.tenant_id]
    );

    res.json({ ok: true, unmatched: rowCount });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/bank-statements/:id/candidates — list unmatched internal records that could match
app.get("/api/bank-statements/:id/candidates", requireDataAuth, async (req, res) => {
  try {
    const stmtId = req.params.id;
    const tenantId = req.tenant_id;

    const { rows: stmtRows } = await pool.query(
      "SELECT bank_account_id FROM public.bank_statements WHERE id = $1 AND tenant_id = $2",
      [stmtId, tenantId]
    );
    if (stmtRows.length === 0) return res.status(404).json({ ok: false, error: "Statement not found" });
    const bankAccountId = stmtRows[0].bank_account_id;

    // Income payments (credits) not yet reconciled
    const { rows: incomes } = await pool.query(
      `SELECT ip.id, ip.amount, ip.created_at::date AS tx_date, ip.payment_type, i.doc_number, i.client_name
       FROM public.income_payments ip
       JOIN public.incomes i ON i.id = ip.income_id
       WHERE ip.bank_account_id = $1 AND ip.tenant_id = $2
         AND NOT EXISTS (
           SELECT 1 FROM public.bank_statement_lines bsl
           WHERE bsl.reconciled_table = 'income_payments' AND bsl.reconciled_id = ip.id
         )
       ORDER BY ip.created_at DESC
       LIMIT 200`,
      [bankAccountId, tenantId]
    );

    // Expenses (debits) not yet reconciled
    const { rows: expenses } = await pool.query(
      `SELECT e.id, e.amount, e.created_at::date AS tx_date, e.payment_type, e.concept, er.name AS recipient_name
       FROM public.expenses e
       LEFT JOIN public.expense_recipients er ON er.id = e.recipient_id
       WHERE e.bank_account_id = $1 AND e.tenant_id = $2
         AND NOT EXISTS (
           SELECT 1 FROM public.bank_statement_lines bsl
           WHERE bsl.reconciled_table = 'expenses' AND bsl.reconciled_id = e.id
         )
       ORDER BY e.created_at DESC
       LIMIT 200`,
      [bankAccountId, tenantId]
    );

    res.json({ ok: true, incomes, expenses });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// SENIAT Fiscal Declarations — Libro de Ventas & Libro de Compras
// =============================================================================

// GET /api/fiscal/libro-ventas — preview sales data for a period
app.get("/api/fiscal/libro-ventas", requireDataAuth, async (req, res) => {
  try {
    const tenantId = req.tenant_id;
    const month = parseInt(req.query.month || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year || String(new Date().getFullYear()));
    const branch = req.query.branch || null;

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);

    let query = `
      SELECT i.id, i.document_number, i.document_type, i.branch, i.created_at,
             i.customer_name, i.customer_id, i.total_amount, i.discount_usd, i.type,
             COALESCE(il.cantidad, 0) as cantidad, COALESCE(il.total_linea_usd, 0) as total_linea_usd,
             COALESCE(il.precio_unitario_usd, 0) as precio_unitario_usd,
             il.codigo_producto, il.descripcion,
             COALESCE(i.exchange_rate, 1) as exchange_rate
      FROM public.incomes i
      LEFT JOIN public.income_lines il ON il.income_id = i.id
      WHERE i.tenant_id = $1
        AND i.created_at >= $2::date
        AND i.created_at < ($3::date + INTERVAL '1 day')
        AND i.type = 'Venta'
    `;
    const params = [tenantId, startDate, endDate];
    let idx = 3;

    if (branch) {
      idx++;
      query += ` AND i.branch = $${idx}`;
      params.push(branch);
    }

    query += ` ORDER BY i.created_at ASC, i.id ASC`;

    const { rows } = await pool.query(query, params);

    // Fetch tenant info
    const { rows: tenants } = await pool.query(
      "SELECT name, rif FROM public.tenants WHERE id = $1",
      [tenantId]
    );
    const tenant = tenants[0] || { name: "Empresa", rif: "J-000000000-0" };

    // Aggregate by document
    const docMap = new Map();
    for (const r of rows) {
      const key = r.id;
      if (!docMap.has(key)) {
        docMap.set(key, {
          document_number: r.document_number,
          document_type: r.document_type,
          branch: r.branch,
          date: r.created_at,
          customer_name: r.customer_name || "",
          customer_id: r.customer_id || "",
          total_amount: 0,
          discount_usd: 0,
          exchange_rate: r.exchange_rate || 1,
          items: [],
        });
      }
      const doc = docMap.get(key);
      doc.total_amount += parseFloat(r.total_linea_usd) || 0;
      doc.discount_usd += parseFloat(r.discount_usd) || 0;
      if (r.codigo_producto) {
        doc.items.push({
          codigo: r.codigo_producto,
          desc: r.descripcion || "",
          qty: parseFloat(r.cantidad) || 0,
          precio: parseFloat(r.precio_unitario_usd) || 0,
          total: parseFloat(r.total_linea_usd) || 0,
        });
      }
    }

    const documents = Array.from(docMap.values());
    const totalVentas = documents.reduce((s, d) => s + d.total_amount, 0);
    const baseImponible = totalVentas / 1.16;
    const ivaDebito = totalVentas - baseImponible;

    res.json({
      ok: true,
      period: { month, year, startDate, endDate },
      tenant: { name: tenant.name, rif: tenant.rif },
      documents,
      summary: {
        total_documents: documents.length,
        total_ventas: Math.round(totalVentas * 100) / 100,
        base_imponible: Math.round(baseImponible * 100) / 100,
        iva_debito: Math.round(ivaDebito * 100) / 100,
      },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/fiscal/libro-compras — preview purchases data for a period
app.get("/api/fiscal/libro-compras", requireDataAuth, async (req, res) => {
  try {
    const tenantId = req.tenant_id;
    const month = parseInt(req.query.month || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year || String(new Date().getFullYear()));
    const branch = req.query.branch || null;

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);

    let query = `
      SELECT ap.id, ap.branch, ap.provider_name, ap.amount, ap.amount_bs,
             ap.concept, ap.exchange_rate, ap.created_at, ap.purchase_doc,
             ap.purchase_source, ap.status
      FROM public.accounts_payable ap
      WHERE ap.tenant_id = $1
        AND ap.created_at >= $2::date
        AND ap.created_at < ($3::date + INTERVAL '1 day')
    `;
    const params = [tenantId, startDate, endDate];
    let idx = 3;

    if (branch) {
      idx++;
      query += ` AND ap.branch = $${idx}`;
      params.push(branch);
    }

    query += ` ORDER BY ap.created_at ASC, ap.id ASC`;

    const { rows } = await pool.query(query, params);

    // Fetch tenant info
    const { rows: tenants } = await pool.query(
      "SELECT name, rif FROM public.tenants WHERE id = $1",
      [tenantId]
    );
    const tenant = tenants[0] || { name: "Empresa", rif: "J-000000000-0" };

    const documents = rows.map(r => {
      const conceptText = r.concept || "";
      const baseAmount = r.amount / 1.16;
      const ivaAmount = r.amount - baseAmount;
      return {
        purchase_doc: r.purchase_doc || "",
        provider_name: r.provider_name || "",
        branch: r.branch,
        date: r.created_at,
        amount_usd: r.amount || 0,
        amount_bs: r.amount_bs || 0,
        exchange_rate: r.exchange_rate || 1,
        base_imponible: Math.round(baseAmount * 100) / 100,
        iva: Math.round(ivaAmount * 100) / 100,
        concept: conceptText,
        status: r.status,
      };
    });

    const totalCompras = documents.reduce((s, d) => s + d.amount_usd, 0);
    const totalBase = documents.reduce((s, d) => s + d.base_imponible, 0);
    const totalIva = documents.reduce((s, d) => s + d.iva, 0);

    res.json({
      ok: true,
      period: { month, year, startDate, endDate },
      tenant: { name: tenant.name, rif: tenant.rif },
      documents,
      summary: {
        total_documents: documents.length,
        total_compras: Math.round(totalCompras * 100) / 100,
        base_imponible: Math.round(totalBase * 100) / 100,
        iva_soadportado: Math.round(totalIva * 100) / 100,
      },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/fiscal/libro-ventas/xml — generate SENIAT XML for Libro de Ventas
app.get("/api/fiscal/libro-ventas/xml", requireDataAuth, async (req, res) => {
  try {
    const tenantId = req.tenant_id;
    const month = parseInt(req.query.month || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year || String(new Date().getFullYear()));
    const branch = req.query.branch || null;

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);

    // Query incomes for the period
    let query = `
      SELECT i.id, i.document_number, i.document_type, i.branch, i.created_at,
             i.customer_name, i.customer_id, i.total_amount, i.discount_usd, i.type,
             COALESCE(i.exchange_rate, 1) as exchange_rate
      FROM public.incomes i
      WHERE i.tenant_id = $1
        AND i.created_at >= $2::date
        AND i.created_at < ($3::date + INTERVAL '1 day')
        AND i.type = 'Venta'
    `;
    const params = [tenantId, startDate, endDate];
    let idx = 3;
    if (branch) { idx++; query += ` AND i.branch = $${idx}`; params.push(branch); }
    query += ` ORDER BY i.created_at ASC, i.id ASC`;

    const { rows } = await pool.query(query, params);

    const { rows: tenants } = await pool.query("SELECT name, rif FROM public.tenants WHERE id = $1", [tenantId]);
    const tenant = tenants[0] || { name: "Empresa", rif: "J-000000000-0" };

    // Build XML
    const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const pad = (n, len = 10) => String(n).padStart(len, "0");

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<LibroCompraVenta xmlns="http://www.seniat.gob.ve/esquemas/libroCompraVenta/v1.1" version="1.1">\n`;
    xml += `  <Encabezado>\n`;
    xml += `    <Razonsocial>${esc(tenant.name)}</Razonsocial>\n`;
    xml += `    <Rif>${esc(tenant.rif)}</Rif>\n`;
    xml += `    <Periodo>${year}/${String(month).padStart(2, "0")}</Periodo>\n`;
    xml += `    <TipoLibro>01</TipoLibro>\n`;
    xml += `    <TipoOperacion>V</TipoOperacion>\n`;
    xml += `    <TotalRenglones>${rows.length}</TotalRenglones>\n`;
    xml += `  </Encabezado>\n`;
    xml += `  <Detalles>\n`;

    let nroLinea = 1;
    for (const r of rows) {
      const totalVta = parseFloat(r.total_amount) || 0;
      const baseImp = totalVta / 1.16;
      const ivaCalc = totalVta - baseImp;
      const dateStr = new Date(r.created_at).toISOString().slice(0, 10);
      const tipoDoc = (r.document_type || "Factura").includes("Nota") ? "03" : "01";

      xml += `    <Dato>\n`;
      xml += `      <NroLinea>${nroLinea++}</NroLinea>\n`;
      xml += `      <TipoDocumento>${tipoDoc}</TipoDocumento>\n`;
      xml += `      <NroFactura>${esc(r.document_number)}</NroFactura>\n`;
      xml += `      <NroControl>${esc(r.document_number)}</NroControl>\n`;
      xml += `      <FechaOperacion>${dateStr}</FechaOperacion>\n`;
      xml += `      <TipoOperacion>1</TipoOperacion>\n`;
      xml += `      <Rif>${esc(r.customer_id || "000000000")}</Rif>\n`;
      xml += `      <RazonSocial>${esc(r.customer_name || "CLIENTE GENERICO")}</RazonSocial>\n`;
      xml += `      <MontoTotal>${totalVta.toFixed(2)}</MontoTotal>\n`;
      xml += `      <BaseImponible>${baseImp.toFixed(2)}</BaseImponible>\n`;
      xml += `      <Alicuota>16.00</Alicuota>\n`;
      xml += `      <IVA>${ivaCalc.toFixed(2)}</IVA>\n`;
      xml += `    </Dato>\n`;
    }

    xml += `  </Detalles>\n`;
    xml += `</LibroCompraVenta>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="libro_ventas_${year}_${String(month).padStart(2, "0")}.xml"`);
    res.send(xml);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/fiscal/libro-compras/xml — generate SENIAT XML for Libro de Compras
app.get("/api/fiscal/libro-compras/xml", requireDataAuth, async (req, res) => {
  try {
    const tenantId = req.tenant_id;
    const month = parseInt(req.query.month || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year || String(new Date().getFullYear()));
    const branch = req.query.branch || null;

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);

    let query = `
      SELECT ap.id, ap.branch, ap.provider_name, ap.amount, ap.amount_bs,
             ap.concept, ap.exchange_rate, ap.created_at, ap.purchase_doc
      FROM public.accounts_payable ap
      WHERE ap.tenant_id = $1
        AND ap.created_at >= $2::date
        AND ap.created_at < ($3::date + INTERVAL '1 day')
    `;
    const params = [tenantId, startDate, endDate];
    let idx = 3;
    if (branch) { idx++; query += ` AND ap.branch = $${idx}`; params.push(branch); }
    query += ` ORDER BY ap.created_at ASC, ap.id ASC`;

    const { rows } = await pool.query(query, params);

    const { rows: tenants } = await pool.query("SELECT name, rif FROM public.tenants WHERE id = $1", [tenantId]);
    const tenant = tenants[0] || { name: "Empresa", rif: "J-000000000-0" };

    const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<LibroCompraVenta xmlns="http://www.seniat.gob.ve/esquemas/libroCompraVenta/v1.1" version="1.1">\n`;
    xml += `  <Encabezado>\n`;
    xml += `    <Razonsocial>${esc(tenant.name)}</Razonsocial>\n`;
    xml += `    <Rif>${esc(tenant.rif)}</Rif>\n`;
    xml += `    <Periodo>${year}/${String(month).padStart(2, "0")}</Periodo>\n`;
    xml += `    <TipoLibro>02</TipoLibro>\n`;
    xml += `    <TipoOperacion>C</TipoOperacion>\n`;
    xml += `    <TotalRenglones>${rows.length}</TotalRenglones>\n`;
    xml += `  </Encabezado>\n`;
    xml += `  <Detalles>\n`;

    let nroLinea = 1;
    for (const r of rows) {
      const totalCpa = parseFloat(r.amount) || 0;
      const baseImp = totalCpa / 1.16;
      const ivaCalc = totalCpa - baseImp;
      const dateStr = new Date(r.created_at).toISOString().slice(0, 10);

      xml += `    <Dato>\n`;
      xml += `      <NroLinea>${nroLinea++}</NroLinea>\n`;
      xml += `      <TipoDocumento>01</TipoDocumento>\n`;
      xml += `      <NroFactura>${esc(r.purchase_doc || "")}</NroFactura>\n`;
      xml += `      <FechaOperacion>${dateStr}</FechaOperacion>\n`;
      xml += `      <TipoOperacion>1</TipoOperacion>\n`;
      xml += `      <Rif>${esc("000000000")}</Rif>\n`;
      xml += `      <RazonSocial>${esc(r.provider_name || "PROVEEDOR")}</RazonSocial>\n`;
      xml += `      <MontoTotal>${totalCpa.toFixed(2)}</MontoTotal>\n`;
      xml += `      <BaseImponible>${baseImp.toFixed(2)}</BaseImponible>\n`;
      xml += `      <Alicuota>16.00</Alicuota>\n`;
      xml += `      <IVA>${ivaCalc.toFixed(2)}</IVA>\n`;
      xml += `    </Dato>\n`;
    }

    xml += `  </Detalles>\n`;
    xml += `</LibroCompraVenta>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="libro_compras_${year}_${String(month).padStart(2, "0")}.xml"`);
    res.send(xml);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// GET /api/fiscal/libro-ventas/txt — generate SENIAT tab-separated Format 1 (Ventas)
app.get("/api/fiscal/libro-ventas/txt", requireDataAuth, async (req, res) => {
  try {
    const tenantId = req.tenant_id;
    const month = parseInt(req.query.month || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year || String(new Date().getFullYear()));
    const branch = req.query.branch || null;

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);

    let query = `
      SELECT i.document_number, i.document_type, i.branch, i.created_at,
             i.customer_name, i.customer_id, i.total_amount,
             COALESCE(i.exchange_rate, 1) as exchange_rate
      FROM public.incomes i
      WHERE i.tenant_id = $1
        AND i.created_at >= $2::date
        AND i.created_at < ($3::date + INTERVAL '1 day')
        AND i.type = 'Venta'
    `;
    const params = [tenantId, startDate, endDate];
    let idx = 3;
    if (branch) { idx++; query += ` AND i.branch = $${idx}`; params.push(branch); }
    query += ` ORDER BY i.created_at ASC`;

    const { rows } = await pool.query(query, params);
    const { rows: tenants } = await pool.query("SELECT name, rif FROM public.tenants WHERE id = $1", [tenantId]);
    const tenant = tenants[0] || { name: "Empresa", rif: "J-000000000-0" };

    // Header line
    let txt = `${tenant.name}\t${tenant.rif}\t${year}/${String(month).padStart(2, "0")}\n`;

    // Data lines (Formato 1 - Libro de Ventas)
    for (const r of rows) {
      const total = parseFloat(r.total_amount) || 0;
      const base = total / 1.16;
      const iva = total - base;
      const dateStr = new Date(r.created_at).toISOString().slice(0, 10);
      const tipoDoc = (r.document_type || "").includes("Nota") ? "03" : "01";

      txt += [
        r.document_number || "",
        dateStr,
        tipoDoc,
        "1",
        r.customer_id || "",
        r.customer_name || "",
        r.document_number || "",
        base.toFixed(2),
        "16.00",
        iva.toFixed(2),
        total.toFixed(2),
        "01",
      ].join("\t") + "\n";
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="formato1_ventas_${year}_${String(month).padStart(2, "0")}.txt"`);
    res.send(txt);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Data Import Module (CSV/Excel upload for invoices, expenses, etc.)
// =============================================================================
const multer = require("multer");
const XLSX = require("xlsx");

const importStorage = multer.memoryStorage();
const importUpload = multer({
  storage: importStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "text/csv",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
      "application/csv",
    ];
    const ext = (file.originalname || "").split(".").pop().toLowerCase();
    if (allowed.includes(file.mimetype) || ["csv", "xlsx", "xls", "txt"].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("File type not allowed. Use CSV or Excel (.csv, .xlsx, .xls)"));
    }
  },
});

function parseUploadedFile(file) {
  const ext = (file.originalname || "").split(".").pop().toLowerCase();
  let rows = [];

  if (ext === "csv" || ext === "txt") {
    const content = file.buffer.toString("utf-8");
    const lines = content.split(/\r?\n/).filter(l => l.trim());
    if (lines.length === 0) return [];
    const delimiter = lines[0].includes("\t") ? "\t" : ",";
    const headers = lines[0].split(delimiter).map(h => h.trim().replace(/^"|"$/g, ""));
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split(delimiter).map(v => v.trim().replace(/^"|"$/g, ""));
      const row = {};
      headers.forEach((h, idx) => { row[h] = vals[idx] || ""; });
      rows.push(row);
    }
  } else {
    const wb = XLSX.read(file.buffer, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
  }

  return rows;
}

// Column mapping presets for different import types
const IMPORT_PRESETS = {
  invoices: {
    required: ["document_number", "document_type", "total_amount"],
    mapping: {
      "documento": "document_number",
      "número": "document_number",
      "numero": "document_number",
      "nro": "document_number",
      "nro_factura": "document_number",
      "factura": "document_number",
      "document_number": "document_number",
      "tipo": "document_type",
      "tipo_documento": "document_type",
      "document_type": "document_type",
      "cliente": "customer_name",
      "nombre_cliente": "customer_name",
      "customer_name": "customer_name",
      "rif": "customer_id",
      "cedula": "customer_id",
      "customer_id": "customer_id",
      "teléfono": "customer_phone",
      "telefono": "customer_phone",
      "phone": "customer_phone",
      "customer_phone": "customer_phone",
      "monto": "total_amount",
      "total": "total_amount",
      "total_amount": "total_amount",
      "total_bs": "total_amount_bs",
      "monto_bs": "total_amount_bs",
      "descuento": "discount_usd",
      "discount": "discount_usd",
      "condición": "payment_condition",
      "condicion": "payment_condition",
      "payment_condition": "payment_condition",
      "vendedor": "seller_name",
      "seller": "seller_name",
      "seller_name": "seller_name",
      "sucursal": "branch",
      "branch": "branch",
      "fecha": "date",
      "fecha_documento": "date",
      "date": "date",
    },
  },
  expenses: {
    required: ["concept", "amount"],
    mapping: {
      "concepto": "concept",
      "concept": "concept",
      "descripción": "concept",
      "descripcion": "concept",
      "monto": "amount",
      "amount": "amount",
      "total": "amount",
      "proveedor": "recipient_name",
      "recipient": "recipient_name",
      "recipient_name": "recipient_name",
      "beneficiario": "recipient_name",
      "tipo_pago": "payment_type",
      "payment_type": "payment_type",
      "forma_pago": "payment_type",
      "sucursal": "branch",
      "branch": "branch",
      "fecha": "date",
      "date": "date",
      "monto_bs": "amount_bs",
      "total_bs": "amount_bs",
      "tasa": "exchange_rate",
      "exchange_rate": "exchange_rate",
    },
  },
};

// POST /api/import/preview — Upload file and return parsed preview
app.post("/api/import/preview", requireDataAuth, importUpload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: "No file uploaded" });

    const type = req.body.type || "invoices";
    const preset = IMPORT_PRESETS[type];
    if (!preset) return res.status(400).json({ ok: false, error: "Unknown import type. Use 'invoices' or 'expenses'" });

    const rawRows = parseUploadedFile(req.file);
    if (rawRows.length === 0) return res.status(400).json({ ok: false, error: "File is empty or has no data rows" });

    // Auto-map columns
    const mappedRows = rawRows.map(row => {
      const mapped = {};
      for (const [srcCol, val] of Object.entries(row)) {
        const normalized = srcCol.toLowerCase().trim();
        const target = preset.mapping[normalized] || normalized;
        mapped[target] = val;
      }
      return mapped;
    });

    const headers = [...new Set(mappedRows.flatMap(r => Object.keys(r)))];

    res.json({
      ok: true,
      filename: req.file.originalname,
      total_rows: mappedRows.length,
      headers,
      rows: mappedRows.slice(0, 100), // preview first 100
      type,
      mapping: preset.mapping,
      required_fields: preset.required,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// POST /api/import/confirm — Import mapped rows into the database
app.post("/api/import/confirm", requireDataAuth, async (req, res) => {
  try {
    const { type, rows, columnMap } = req.body || {};
    if (!type || !rows || !Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ ok: false, error: "type and rows[] required" });
    }

    const tenantId = req.tenant_id;
    let imported = 0;
    let skipped = 0;
    const errors = [];

    if (type === "invoices") {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        try {
          const docNum = r.document_number || r.nro || "";
          const docType = r.document_type || "Factura";
          const amount = parseFloat(String(r.total_amount || r.amount || r.monto || "0").replace(/[^\d.-]/g, ""));
          if (!docNum || isNaN(amount) || amount <= 0) { skipped++; continue; }

          const cond = (r.payment_condition || "Contado").trim();
          const validCond = ["Contado", "Inicial de Cashea", "Credito"].includes(cond) ? cond : "Contado";
          const br = (r.branch || r.sucursal || "Boleita").trim();
          const validBranch = ["Boleita", "Sabana Grande"].includes(br) ? br : "Boleita";
          const docValid = ["Factura", "Recibo", "Nota de Entrega"].includes(docType) ? docType : "Factura";

          // Check for duplicate document_number within same tenant
          const { rows: existing } = await pool.query(
            "SELECT id FROM public.incomes WHERE document_number = $1 AND tenant_id = $2 LIMIT 1",
            [docNum, tenantId]
          );
          if (existing.length > 0) { skipped++; continue; }

          // Insert income
          const { rows: incomeRows } = await pool.query(
            `INSERT INTO public.incomes (tenant_id, branch, document_type, document_number, payment_condition, customer_name, customer_id, customer_phone, total_amount, discount_usd, created_by_email)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
            [tenantId, validBranch, docValid, docNum, validCond,
             r.customer_name || null, r.customer_id || null, r.customer_phone || null,
             amount, parseFloat(String(r.discount_usd || "0").replace(/[^\d.-]/g, "")) || 0,
             req.user.email]
          );
          imported++;
        } catch (e2) {
          skipped++;
          errors.push({ row: i + 1, error: e2.message });
        }
      }
    } else if (type === "expenses") {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        try {
          const concept = r.concept || r.description || "";
          const amount = parseFloat(String(r.amount || r.total || r.monto || "0").replace(/[^\d.-]/g, ""));
          if (!concept || isNaN(amount) || amount <= 0) { skipped++; continue; }

          const br = (r.branch || r.sucursal || "Boleita").trim();
          const validBranch = ["Boleita", "Sabana Grande"].includes(br) ? br : "Boleita";
          const payType = (r.payment_type || "Efectivo $").trim();

          // Find or create recipient
          let recipientId = null;
          const recipientName = r.recipient_name || r.proveedor || r.recipient || "Desconocido";
          const { rows: existingR } = await pool.query(
            "SELECT id FROM public.expense_recipients WHERE UPPER(name) = UPPER($1) AND tenant_id = $2 LIMIT 1",
            [recipientName, tenantId]
          );
          if (existingR.length > 0) {
            recipientId = existingR[0].id;
          } else {
            const { rows: newR } = await pool.query(
              "INSERT INTO public.expense_recipients (tenant_id, type, name) VALUES ($1, 'Otro', $2) RETURNING id",
              [tenantId, recipientName]
            );
            recipientId = newR[0].id;
          }

          const exRate = parseFloat(String(r.exchange_rate || r.tasa || "0").replace(/[^\d.-]/g, "")) || null;
          const amountBs = r.amount_bs ? parseFloat(String(r.amount_bs).replace(/[^\d.-]/g, "")) : (exRate ? amount * exRate : null);

          await pool.query(
            `INSERT INTO public.expenses (tenant_id, branch, recipient_id, concept, payment_type, amount, exchange_rate, amount_bs)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [tenantId, validBranch, recipientId, concept, payType, amount, exRate, amountBs]
          );
          imported++;
        } catch (e2) {
          skipped++;
          errors.push({ row: i + 1, error: e2.message });
        }
      }
    } else {
      return res.status(400).json({ ok: false, error: "Unknown type. Use 'invoices' or 'expenses'" });
    }

    res.json({ ok: true, imported, skipped, errors: errors.slice(0, 20) });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

// =============================================================================
// Start server
// =============================================================================
app.listen(PORT, () => console.log("tdp-erp-core-server listening on", PORT));
