# ARCH-001 — Arquitectura Técnica del Core

> **Estado:** Borrador
> **Autor:** TDP Engineering
> **Fecha:** 2026-07-02
> **Supersede:** — (primera versión)
> **Requiere:** PRODUCT-002 (Arquitectura Funcional)

---

## Tabla de Contenidos

1. [Propósito](#1-propósito)
2. [Bounded Contexts](#2-bounded-contexts)
3. [Reglas de Dependencia](#3-reglas-de-dependencia)
4. [Decisión de Tenant](#4-decisión-de-tenant)
5. [Naming Definitivo](#5-naming-definitivo)
6. [Qué va en TDP Core](#6-qué-va-en-tdp-core)
7. [Qué va en Professional Services](#7-qué-va-en-professional-services)
8. [Qué va en Accounting](#8-qué-va-en-accounting)
9. [Qué va en Venezuela](#9-qué-va-en-venezuela)
10. [Qué va en ACAD Implementation](#10-qué-va-en-acad-implementation)
11. [Precondiciones para SQL](#11-precondiciones-para-sql)

---

## 1. Propósito

Definir la arquitectura técnica definitiva del Core de TDP ERP antes de diseñar el SQL final. Este documento traduce la arquitectura funcional (PRODUCT-002) en decisiones técnicas concretas: bounded contexts, esquemas de base de datos, reglas de tenant, nomenclatura y responsabilidades de cada capa.

No se escribe SQL aquí. No se modifica código. No se toca ACAD.

---

## 2. Bounded Contexts

Cada Bounded Context es un subsistema con su propio modelo de datos, lenguaje ubicuo y límites transaccionales. Se implementa como un esquema de PostgreSQL independiente con su propio prefijo.

### 2.1 Identity (`core_identity`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Autenticación, registro, sesiones, MFA, OAuth, password management. La identidad de la persona física que opera el sistema. |
| **Entidades primarias** | `users`, `sessions`, `credentials`, `mfa_devices`, `oauth_providers`, `refresh_tokens` |
| **Límite** | No conoce organizaciones, roles ni permisos de negocio. Solo sabe "quién es" la persona. |
| **Esquema** | `core_identity` |
| **Eventos** | `core.identity.user.created`, `core.identity.user.authenticated`, `core.identity.user.password_changed` |

### 2.2 Organizations (`core_organizations`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Estructura jerárquica de la entidad organizativa: holding → empresa legal → sucursal. Contexto de ejecución para todo el sistema. |
| **Entidades primarias** | `organizations` (árbol padre-hijo), `organization_types` (group, legal, branch), `organization_configs` |
| **Límite** | No conoce usuarios, roles ni datos de negocio. Solo estructura. |
| **Esquema** | `core_organizations` |
| **Nota** | Es el **tenant raíz** del sistema. Toda operación ocurre dentro de un `organization_id`. |

### 2.3 Professional Services (`ps_core`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Clientes comerciales, proyectos, time tracking, facturación profesional, gastos. Entidades de dominio transversales a firmas de servicios. |
| **Entidades primarias** | `clients` (persona/empresa comercial), `projects`, `time_entries`, `professional_invoices`, `expenses` |
| **Límite** | No conoce contabilidad, país ni regulación local. |
| **Esquema** | `ps_core` |
| **Dependencia** | `core_organizations` (un cliente pertenece a una organización) |

### 2.4 Files (`core_files`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Upload, download, versionado, metadata, storage backend abstraction (S3/MinIO/local). |
| **Entidades primarias** | `files`, `file_versions`, `file_shares`, `storage_backends` |
| **Límite** | No conoce el contenido ni el contexto de negocio del archivo. |
| **Esquema** | `core_files` |

### 2.5 Tasks (`core_tasks`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Tareas genéricas con asignación, prioridad, deadline, comentarios, workflow. |
| **Entidades primarias** | `tasks`, `task_assignments`, `task_comments`, `task_watchers` |
| **Esquema** | `core_tasks` |

### 2.6 Workflow (`core_workflow`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Máquina de estados genérica. Definiciones de workflow, estados, transiciones, guards, acciones. Sin semántica de dominio. |
| **Entidades primarias** | `workflow_definitions`, `workflow_states`, `workflow_transitions`, `workflow_instances`, `workflow_guards`, `workflow_actions` |
| **Esquema** | `core_workflow` |
| **Uso** | Cualquier módulo instancia un workflow. Ej: accounting crea "aprobación de asientos" sobre el motor genérico. |

### 2.7 Notifications (`core_notifications`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Canal único. Templateado, cola de envío, canales (in-app, email, SMS, push), preferencias del usuario. |
| **Entidades primarias** | `notification_templates`, `notification_queue`, `notification_channels`, `user_notification_preferences` |
| **Esquema** | `core_notifications` |

### 2.8 Audit (`core_audit`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Log inmutable de cambios. Append-only. Diferencias por columna. Consultable por recurso, actor, tiempo. |
| **Entidades primarias** | `audit_entries` (tabla única de append-only), `audit_resource_types` |
| **Esquema** | `core_audit` |
| **Retención** | Configurable por tipo de recurso. Política de archive/purge. |

### 2.9 Events (`core_events`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Event bus. Pub/sub con tipado, persistencia, DLQ, retry, pipe a webhooks/colas. |
| **Entidades primarias** | `event_store` (eventos publicados), `event_subscriptions`, `event_dlq`, `event_outbox` |
| **Esquema** | `core_events` |

### 2.10 Integrations (`core_integrations`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Conectores declarativos REST/SOAP/GraphQL. Credenciales, rate limiting, mapeo de campos, logging. |
| **Entidades primarias** | `integration_definitions`, `integration_credentials`, `integration_logs`, `integration_mappings`, `endpoint_definitions` |
| **Esquema** | `core_integrations` |

### 2.11 Forms (`core_forms`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Motor de formularios dinámicos schema-driven. Definición de campos, layouts, validación, condiciones, eventos. Headless. |
| **Entidades primarias** | `form_schemas`, `form_submissions`, `form_field_definitions`, `form_validation_rules` |
| **Esquema** | `core_forms` |

### 2.12 AI (`core_ai`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Abstraction layer sobre modelos de IA (LLM, embeddings, clasificación). Prompt management, context window, cost tracking. |
| **Entidades primarias** | `ai_providers`, `ai_prompts`, `ai_conversations`, `ai_usage_logs` |
| **Esquema** | `core_ai` |
| **Nota** | No contiene lógica de negocio. Solo el mecanismo de invocación. |

### 2.13 Accounting (`acct_core`)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Contabilidad de doble entrada: catálogo de cuentas, asientos, libro mayor, periodos, cierres, reportes financieros base. |
| **Entidades primarias** | `chart_of_accounts`, `journal_entries`, `journal_entry_lines`, `account_balances`, `accounting_periods`, `closing_entries` |
| **Esquema** | `acct_core` |
| **Límite** | No conoce país, impuestos, retenciones, ni regulación local. El catálogo de cuentas es un **motor** — los presets son responsabilidad del país o del cliente. |

### 2.14 Country Regulations (`ve_`, `mx_`, `co_`, etc.)

| Aspecto | Decisión |
|---|---|
| **Responsabilidad** | Conocimiento fiscal y regulatorio de un país específico. |
| **Entidades primarias** | Varía por país. Ej VE: `iva_books`, `islr_withholdings`, `retiva`, `bcv_rates`, `legal_books`. |
| **Esquema** | `ve_regulations` (Venezuela), `mx_regulations` (México), etc. |
| **Dependencia** | Siempre sobre `acct_core`. Usa el motor contable para generar asientos desde la lógica fiscal local. |

---

## 3. Reglas de Dependencia

### 3.1 Principio Fundamental

```
core      ←  no conoce absolutamente nada fuera de sí mismo
ps        ←  conoce core
acct      ←  conoce core, pero NO conoce ps
country   ←  conoce core + acct (opcionalmente ps si el negocio lo requiere)
client    ←  conoce todo (es el compositor final)
```

### 3.2 Matriz de Dependencias

| Capa | Depende de | NO depende de |
|---|---|---|
| `core_*` | — (solo stdlib, solo sus propios esquemas) | Ninguna otra capa |
| `ps_core` | `core_identity`, `core_organizations`, `core_tasks`, `core_files`, `core_workflow`, `core_events`, `core_notifications` | `acct_core`, `ve_*`, cualquier country |
| `acct_core` | `core_organizations`, `core_workflow`, `core_events`, `core_audit`, `core_forms` | `ps_core`, `ve_*`, cualquier country |
| `ve_regulations` | `acct_core`, `core_integrations`, `core_events` | `ps_core` (a menos que el negocio lo requiera) |
| `acad_implementation` | Todas las anteriores | — |

### 3.3 Regla de Oro

> **Professional Services no conoce Accounting.**
> **Accounting no conoce Professional Services.**
> **Venezuela no conoce Professional Services.**
> **Venezuela depende de Accounting.**

Un cliente comercial (`ps_core.clients`) no tiene cuenta contable. Una empresa legal (`core_organizations`) es quien tiene catálogo de cuentas. El vínculo cliente↔contabilidad se hace por eventos, no por FK directa.

---

## 4. Decisión de Tenant

### 4.1 Tenant Raíz: `core_organizations.organizations`

La unidad de tenant principal es la **Organización** (nodo raíz del árbol organización → empresa legal → sucursal).

**Razones:**

1. **Universalidad:** Toda entidad del sistema (usuario, cliente, asiento contable, factura) pertenece a una organización. No hay entidad huérfana.
2. **Multi-firma nativa:** Una instancia del sistema puede albergar múltiples firmas contables, restaurantes, talleres — cada una como una organización raíz distinta.
3. **Aislamiento de datos:** El `organization_id` está en toda tabla del sistema. Ninguna consulta cruza organizaciones sin intención explícita.
4. **Jerarquía flexible:** El árbol permite que una organización contenga empresas legales en distintos países sin mezclar datos.

### 4.2 Alternativas Rechazadas

| Alternativa | Razón de rechazo |
|---|---|
| `ps_firms` como tenant | La firma es un concepto de Professional Services. Una implementación sin PS (ej: restaurant-only) no tendría tenant. |
| `acct_companies` como tenant | La empresa legal cambia (se crea, se fusiona, se cierra). El tenant debe ser más estable. |
| `users` como tenant | El usuario cambia de contexto. No es un tenant. |

### 4.3 Modelo de Tenant

```sql
-- Esquema: core_organizations

-- Nodo raíz: la organización (holding, firma, grupo)
organization (id, parent_id=NULL, type='group', name, slug, config)

-- Nodo intermedio: empresa legal con RIF/NIT/RFC
organization (id, parent_id=root, type='legal', legal_name, tax_id, country, config)

-- Nodo hoja: sucursal física
organization (id, parent_id=legal, type='branch', name, address, config)
```

### 4.4 Context Switching

El usuario se autentica en la organización raíz. Puede cambiar de contexto activo:

- `active_legal_entity` → qué empresa legal está operando
- `active_branch` → qué sucursal está operando

El `organization_id` en toda tabla del sistema SIEMPRE es el nodo al que pertenece el registro. Si un asiento contable pertenece a una empresa legal, lleva su `organization_id`. Si un gasto pertenece a una sucursal, lleva el `organization_id` de la sucursal.

### 4.5 Estrategia de Aislamiento

| Estrategia | Aplica a |
|---|---|
| **Row-Level Security (RLS)** | Todas las tablas de todos los esquemas. Filtro por `organization_id`. |
| **Esquemas separados por país** | `ve_regulations`, `mx_regulations` — no mezclar datos de distintos países. |
| **Esquemas separados por vertical** | `ps_core`, `acct_core` — no mezclar dominios. |
| **Sin schema-per-tenant** | No crear esquemas por cliente. Una sola base de datos con RLS multi-tenant. |

---

## 5. Naming Definitivo

### 5.1 Esquemas de Base de Datos

| Prefijo | Esquema | Propósito |
|---|---|---|
| `core_identity` | `core_identity` | Autenticación, usuarios, sesiones |
| `core_organizations` | `core_organizations` | Árbol organizacional, tenant |
| `core_files` | `core_files` | Gestión de archivos |
| `core_tasks` | `core_tasks` | Tareas genéricas |
| `core_workflow` | `core_workflow` | Motor de workflows |
| `core_notifications` | `core_notifications` | Notificaciones multicanal |
| `core_audit` | `core_audit` | Auditoría inmutable |
| `core_events` | `core_events` | Event bus |
| `core_integrations` | `core_integrations` | Conectores externos |
| `core_forms` | `core_forms` | Formularios dinámicos |
| `core_ai` | `core_ai` | Abstraction layer IA |
| `ps_core` | `ps_core` | Professional Services |
| `acct_core` | `acct_core` | Accounting vertical |
| `ve_regulations` | `ve_regulations` | Venezuela fiscal |
| `mx_regulations` | `mx_regulations` | México fiscal |
| `acad_client` | `acad_client` | ACAD implementation (datos de cliente, no arquitectura de plataforma) |

### 5.2 Tablas

Formato: `<schema>.<entidad_en_singular>`

```
core_identity.users
core_organizations.organizations
ps_core.clients
acct_core.journal_entries
ve_regulations.iva_books
```

### 5.3 Código (TypeScript/Python)

Los módulos en el monorepo siguen el mismo prefijo:

```
packages/
  core-identity/
  core-organizations/
  core-files/
  core-tasks/
  core-workflow/
  core-notifications/
  core-audit/
  core-events/
  core-integrations/
  core-forms/
  core-ai/
  ps-core/
  acct-core/
  ve-regulations/
  acad-client/
```

### 5.4 PK/FK Naming

| Regla | Ejemplo |
|---|---|
| PK siempre `id` tipo `uuid` | `id UUID DEFAULT gen_random_uuid()` |
| FK: `<tabla_origen>_id` | `organization_id UUID REFERENCES core_organizations.organizations(id)` |
| Unique business key: `<dominio>_<campo>` | `client_external_ref VARCHAR UNIQUE` |

### 5.5 Convención SQL

```sql
-- TODO: se materializará cuando se diseñe el SQL definitivo.
-- Reglas:
-- 1. CREATE SCHEMA explícito
-- 2. Extensiones: pgcrypto (gen_random_uuid), pg_trgm (búsqueda)
-- 3. Todas las tablas con created_at / updated_at
-- 4. RLS habilitado por defecto
-- 5. Índices en organization_id + foreign keys
```

---

## 6. Qué va en TDP Core

Todo lo que es **infraestructura de plataforma**. No conoce dominio de negocio, vertical, país ni cliente.

### 6.1 Esquemas

| Esquema | Contenido |
|---|---|
| `core_identity` | `users`, `sessions`, `credentials`, `mfa_devices`, `oauth_providers`, `refresh_tokens` |
| `core_organizations` | `organizations`, `organization_types`, `organization_configs` |
| `core_files` | `files`, `file_versions`, `file_shares`, `storage_backends` |
| `core_tasks` | `tasks`, `task_assignments`, `task_comments`, `task_watchers` |
| `core_workflow` | `workflow_definitions`, `workflow_states`, `workflow_transitions`, `workflow_instances`, `workflow_guards`, `workflow_actions` |
| `core_notifications` | `notification_templates`, `notification_queue`, `notification_channels`, `user_notification_preferences` |
| `core_audit` | `audit_entries` (append-only) |
| `core_events` | `event_store`, `event_subscriptions`, `event_dlq`, `event_outbox` |
| `core_integrations` | `integration_definitions`, `integration_credentials`, `integration_logs`, `integration_mappings`, `endpoint_definitions` |
| `core_forms` | `form_schemas`, `form_submissions`, `form_field_definitions`, `form_validation_rules` |
| `core_ai` | `ai_providers`, `ai_prompts`, `ai_conversations`, `ai_usage_logs` |

### 6.2 Lo que NO va en Core

- IVA, ISLR, RETIVA, cualquier impuesto → país
- Clientes comerciales, proyectos, time tracking → Professional Services
- Asientos contables, catálogo de cuentas → Accounting
- Nómina, empleados → vertical HR (o payroll)
- Productos, inventario → vertical commerce/retail/workshop
- Facturación específica por país → país
- FORDMAC, FORMATO, cualquier lógica de cliente → cliente

### 6.3 Mecanismos del Core

El Core expone **motores**, no datos de negocio:

| Motor | Esquema | Qué hace |
|---|---|---|
| Auth engine | `core_identity` | Autenticar, verificar, emitir tokens |
| Organization engine | `core_organizations` | Resolver jerarquía, contexto, aislamiento |
| Workflow engine | `core_workflow` | Evaluar estados, transiciones, guards |
| Form engine | `core_forms` | Renderizar formularios desde schema, validar |
| Event bus | `core_events` | Publicar, suscribir, encolar, re-intentar |
| Audit engine | `core_audit` | Registrar diff inmutable |
| Integration engine | `core_integrations` | Conectar con APIs externas |
| File engine | `core_files` | Almacenar y servir archivos |
| Notification engine | `core_notifications` | Enviar notificaciones multicanal |
| AI engine | `core_ai` | Invocar modelos de IA |

Ninguno de estos motores importa una entidad de negocio.

---

## 7. Qué va en Professional Services

### 7.1 Esquema `ps_core`

| Tabla | Propósito |
|---|---|
| `clients` | Cliente comercial (persona o empresa). `type: "person" \| "company"`. Puede tener `legal_entity_id` opcional apuntando a `core_organizations.organizations` con `type='legal'`. |
| `client_contacts` | Contactos del cliente (nombre, email, teléfono, rol). |
| `projects` | Proyecto o engagement. Vinculado a un cliente. Periodo, presupuesto, estado. |
| `project_members` | Personas asignadas al proyecto (usuarios del sistema). Rol dentro del proyecto. |
| `time_entries` | Registro de horas. Vinculado a proyecto + miembro. Fecha, horas, descripción, billable. |
| `professional_invoices` | Factura profesional emitida a un cliente. Líneas, totales, estado. |
| `professional_invoice_lines` | Líneas de la factura profesional. Concepto, cantidad, tarifa, total. |
| `expenses` | Gastos reembolsables. Vinculados a proyecto. Categoría, monto, comprobante. |
| `engagement_contracts` | Contrato o acuerdo de servicio. Términos, alcance, renovación. |

### 7.2 Relaciones

```
core_organizations.organizations (root)
  └── ps_core.clients (pertenece a la organización)
        └── ps_core.projects
              ├── ps_core.project_members
              ├── ps_core.time_entries
              └── ps_core.expenses
```

### 7.3 Lo que NO es Professional Services

- Accounting (asientos, cuentas, balances) → `acct_core`
- País (IVA, ISLR, CFDI) → `ve_regulations`, `mx_regulations`
- Empleados, nómina → vertical HR
- Productos físicos, inventario → commerce/retail

---

## 8. Qué va en Accounting

### 8.1 Esquema `acct_core`

| Tabla | Propósito |
|---|---|
| `chart_of_accounts` | Catálogo de cuentas. Árbol padre-hijo. Código, nombre, tipo (asset, liability, equity, income, expense), nivel. El **motor** que permite a cualquier país/cliente definir su plan de cuentas. |
| `accounting_periods` | Periodo contable. Fecha inicio, fin, estado (open/closed/locked). |
| `journal_entries` | Asiento contable. Fecha, descripción, tipo, estado, periodo. Workflow-enabled. |
| `journal_entry_lines` | Línea de asiento. Cuenta, débito, crédito, centro de costo, referencia. |
| `account_balances` | Saldos de cuenta por periodo. Débito, crédito, saldo actual. Cache materializado para performance. |
| `closing_entries` | Registro de cierres contables. Periodo, tipo (monthly/yearly), resultado. |
| `cost_centers` | Centro de costo opcional. Árbol. |
| `financial_reports_base` | Reportes base (balance general, P&L, trial balance). Definiciones de qué cuentas incluye cada línea. El reporting específico (IVA, ISLR) va en país. |

### 8.2 Reglas de Accounting

1. **No conoce PS.** Un asiento no referencia un `client` de PS. Si necesita saber el cliente, lo obtiene por evento o por referencia externa.
2. **No conoce país.** El catálogo de cuentas es un motor. Los presets (plan contable venezolano, mexicano, colombiano) los define cada país.
3. **Doble entrada.** Toda transacción genera al menos dos líneas. El motor valida que débito = crédito.
4. **Periodos inmutables.** Una vez cerrado un periodo, no se pueden crear asientos en él sin autorización explícita (re-apertura auditada).

### 8.3 Uso de motores del Core

| Core Engine | Uso en Accounting |
|---|---|
| `core_workflow` | Workflow de asiento: borrador → revisado → contabilizado → anulado |
| `core_audit` | Diff inmutable de todo cambio en asientos, cuentas, periodos |
| `core_events` | `accounting.journal_entry.posted`, `accounting.period.closed` |
| `core_forms` | Schema del formulario de asiento contable (definido por accounting, renderizado por forms) |

---

## 9. Qué va en Venezuela

### 9.1 Esquema `ve_regulations`

| Tabla | Propósito |
|---|---|
| `iva_rates` | Tasas de IVA general, reducido, adicional. Histórico por fecha. |
| `iva_purchase_books` | Libro de compras IVA. Registro por factura recibida. Vinculado a asiento contable. |
| `iva_sales_books` | Libro de ventas IVA. Registro por factura emitida. Vinculado a asiento contable. |
| `islr_withholding_rates` | Tabla de retención ISLR por concepto, monto, persona jurídica/natural. |
| `islr_withholding_certificates` | Certificados de retención ISLR emitidos/recibidos. |
| `retiva_withholdings` | RETIVA: retenciones de IVA. |
| `bcv_rates` | Tasas de cambio oficial BCV. Histórico por fecha. |
| `legal_books_ve` | Libros Legales Venezuela (ventas, compras, ISLR). Formato SENIAT. |
| `fiscal_years` | Año fiscal venezolano. Configuración de periodos. |
| `taxpayer_registries` | Información de registro fiscal (RIF, SENIAT, administración tributaria). |
| `fiscal_reports_ve` | Reportes fiscales específicos de Venezuela (declaraciones IVA, ISLR, RETIVA). |

### 9.2 Reglas de Venezuela

1. **Depende de `acct_core`.** Un libro IVA se genera desde asientos contables. `ve_regulations` lee `acct_core.journal_entry_lines`, los clasifica por cuenta de IVA, y produce los libros.
2. **No depende de `ps_core`.** El contribuyente es una `organization` con `type='legal'`, no un `client`.
3. **Usa `core_integrations`** para conector BCV (tasa de cambio) y conector SENIAT (declaraciones).
4. **Usa `core_forms`** para definir los formularios de declaración IVA/ISLR (schemas específicos de VE sobre el motor genérico).

### 9.3 Relación Accounting ↔ Venezuela

```
acct_core.journal_entries (asiento contable)
  └── ve_regulations.iva_purchase_books (clasificación IVA compras)
  └── ve_regulations.iva_sales_books (clasificación IVA ventas)

ve_regulations (cálculo IVA venezolano)
  └── genera asientos de ajuste en acct_core (ej: IVA débito fiscal)
```

---

## 10. Qué va en ACAD Implementation

### 10.1 Esquema `acad_client`

ACAD no crea nuevos esquemas de plataforma. `acad_client` es un esquema para datos propietarios de la implementación ACAD que no pertenecen a ninguna capa reusable.

| Tabla | Propósito | ¿Podría ir a capa reusable? |
|---|---|---|
| `formatos_seniat` | Formatos específicos de presentación SENIAT para ACAD | No — es config de cliente |
| `acad_workflows` | Workflows propietarios de ACAD sobre el motor genérico | No — son instancias de `core_workflow` con config de ACAD |
| `acad_dashboards` | Dashboards específicos ACAD | No — visualización de cliente |
| `client_config` | Configuración general de la instancia ACAD | No — colores, logo, preferencias |
| `acad_fiscal_profiles` | Perfiles fiscales ACAD por empresa cliente | No — mapeo propietario ACAD |

### 10.2 Regla ACAD

ACAD **no modifica** ningún esquema `core_*`, `ps_core`, `acct_core` ni `ve_regulations`. Toda personalización vive en `acad_client` o se configura vía:

- **Module Registry** (activar/desactivar módulos)
- **Menu Registry** (personalizar navegación)
- **Config** (feature flags)
- **Plugin Engine** (hooks en puntos de extensión del Core)
- **Workflow Engine** (definir workflows propietarios)

### 10.3 Lo que ACAD configura (no implementa)

| Concepto | Mecanismo |
|---|---|
| Qué módulos están activos | `config/modules.ts` → `ModuleRegistry` |
| Roles y permisos del contador venezolano | `core_identity` roles + permisos |
| Plan contable venezolano | `acct_core.chart_of_accounts` (seed data, no código) |
| Tasas de IVA/ISLR | `ve_regulations` (seed data) |
| Workflows de aprobación de asientos | `core_workflow` (definiciones) |
| Formularios de declaración | `core_forms` (schemas) |
| Conectores BCV y SENIAT | `core_integrations` (definiciones) |

---

## 11. Precondiciones para SQL

No se escribe el SQL definitivo hasta que todo esto exista y esté validado:

### 11.1 Checklist

| # | Ítem | Estado |
|---|---|---|
| 1 | **Este documento (ARCH-001)** aprobado por el equipo | Pendiente |
| 2 | **PRODUCT-002** aprobado (arquitectura funcional) | Existe |
| 3 | **Bounded Contexts** mapeados con entidades, eventos, dependencias (secciones 2-3) | ✅ Definido aquí |
| 4 | **Decisión de tenant** firmada: `core_organizations` | ✅ Definido aquí |
| 5 | **Naming conventions** acordadas para schemas, tablas, columnas (sección 5) | ✅ Definido aquí |
| 6 | **Catálogo de cuentas contable base** (preset Venezuela) — contenido, no estructura | Pendiente |
| 7 | **Mapa de impuestos Venezuela** (IVA, ISLR, RETIVA) — tasas, reglas de cálculo, periodicidad | Pendiente |
| 8 | **Formato de Libros Legales Venezuela** — columnas, fórmulas, agrupaciones | Pendiente |
| 9 | **Workflows contables** mapeados (cierres, aprobaciones, ajustes) | Pendiente |
| 10 | **Permisos y roles** del contador venezolano identificados | Pendiente |
| 11 | **Eventos del dominio** catalogados por bounded context | Pendiente |
| 12 | **Integraciones externas** identificadas (BCV, SENIAT, bancos) | Pendiente |

### 11.2 Proceso

```
ARCH-001 aprobado
  ↓
Cada Bounded Context produce su modelo ER detallado
  ↓
Seed data de Venezuela (cuentas, impuestos, tasas)
  ↓
SQL final como proyección natural de modelos + seeds
  ↓
Migraciones en orden topológico por dependencia de esquemas
```

### 11.3 Orden de Creación de Esquemas

1. `core_identity` (base de autenticación)
2. `core_organizations` (tenant raíz)
3. `core_audit` + `core_events` (infraestructura transversal)
4. `core_workflow` + `core_forms` + `core_notifications` (motores genéricos)
5. `core_files` + `core_integrations` + `core_tasks` + `core_ai` (motores restantes)
6. `ps_core` (Professional Services)
7. `acct_core` (Accounting vertical)
8. `ve_regulations` (Venezuela fiscal)
9. `acad_client` (implementación ACAD)

---

## Apéndice A: Diagrama de Contextos

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         ACAD CLIENT (acad_client)                       │
│  ┌─────────────────────────────────────────────────────────────────────┐│
│  │  VENEZUELA REGULATIONS (ve_regulations)                             ││
│  │  ┌─────────────────────────────────────────────────────────────────┐││
│  │  │  ACCOUNTING VERTICAL (acct_core)                                │││
│  │  │  ┌─────────────────────────────────────────────────────────────┐│││
│  │  │  │  PROFESSIONAL SERVICES (ps_core)                            ││││
│  │  │  │  ┌─────────────────────────────────────────────────────────┐││││
│  │  │  │  │  TDP CORE (core_identity, core_organizations,            │││││
│  │  │  │  │  core_workflow, core_forms, core_events, core_audit,    │││││
│  │  │  │  │  core_files, core_tasks, core_notifications,             │││││
│  │  │  │  │  core_integrations, core_ai)                             │││││
│  │  │  │  └─────────────────────────────────────────────────────────┘││││
│  │  │  └─────────────────────────────────────────────────────────────┘│││
│  │  └─────────────────────────────────────────────────────────────────┘││
│  └─────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────┘

Flechas de dependencia (→ = conoce):
  ps_core → core_*
  acct_core → core_* (NO → ps_core)
  ve_regulations → acct_core, core_* (NO → ps_core)
  acad_client → todo
```

## Apéndice B: Referencia de Esquemas vs. Schema Actual (RG7)

| Schema actual en `schema-final.sql` | Destino ARCH-001 | Notas |
|---|---|---|
| `public.brands` | Eliminar o migrar a vertical commerce | Especificidad de inventario |
| `public.products` | Eliminar o migrar a vertical commerce | Producto físico con stock |
| `public.suppliers` | Eliminar o migrar a vertical purchases | |
| `public.customers` | `ps_core.clients` | Cliente comercial |
| `public.incomes` | Eliminar o migrar a vertical sales | Es factura de venta POS |
| `public.expenses` | `ps_core.expenses` | Gasto profesional |
| `public.purchase_orders` | Eliminar o migrar a vertical purchases | |
| `public.bank_accounts` | `acct_core.chart_of_accounts` (tipo cuenta bancaria) | Es un tipo de cuenta contable |
| `public.bank_audit_logs` | `core_audit.audit_entries` | Reemplazar por audit engine |
| Tablas de restaurant | Eliminar o migrar a vertical restaurant | |
| Tablas de workshop | Eliminar o migrar a vertical workshop | |

## Apéndice C: Glosario Técnico

| Término | Definición |
|---|---|
| **Bounded Context** | Subsystem with its own data model, ubiquitous language, and transactional boundary. Implemented as a PostgreSQL schema. |
| **Tenant** | Organizational root that owns all data. `organization_id` in every row. |
| **Context Switch** | Change of active legal entity or branch without re-authentication. |
| **Motor** | Generic engine with no business semantics. Ex: workflow engine, form engine. |
| **Vertical** | Business domain module: Accounting, Restaurant, Workshop, Retail, HR, etc. |
| **Country Module** | Fiscal/regulatory knowledge for a specific country. |
| **Client Implementation** | Concrete application for a specific customer, composing core + verticals + countries. |
| **RLS** | Row-Level Security. PostgreSQL policy filtering by `organization_id`. |
| **Event Bus** | Pub/sub system for loosely coupled communication between bounded contexts. |
| **Append-Only** | Audit table that never deletes or updates, only inserts. |
