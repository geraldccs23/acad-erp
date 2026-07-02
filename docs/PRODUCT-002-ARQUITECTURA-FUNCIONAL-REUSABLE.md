# PRODUCT-002 — Arquitectura Funcional Reusable de TDP ERP Core

---

## 1. Capas Definitivas

```
┌─────────────────────────────────────────────────────────────────────┐
│  5.  CLIENT IMPLEMENTATIONS                                        │
│       (ACAD Accounting Venezuela, Rest. Motocadena, etc.)           │
├─────────────────────────────────────────────────────────────────────┤
│  4.  COUNTRY / REGULATION MODULES                                  │
│       (Venezuela IVA/ISLR, México CFDI, Colombia DIAN, etc.)       │
├─────────────────────────────────────────────────────────────────────┤
│  3.  VERTICAL MODULES                                              │
│       (Accounting, Restaurant, Workshop, Retail, etc.)              │
├─────────────────────────────────────────────────────────────────────┤
│  2.  PROFESSIONAL SERVICES CORE                                    │
│       (CRM, Projects, Time Tracking, Invoicing, Expenses)           │
├─────────────────────────────────────────────────────────────────────┤
│  1.  TDP ERP CORE (PLATFORM)                                       │
│       (Auth, Users, Orgs, Workflow, Forms, Audit, Events, etc.)     │
└─────────────────────────────────────────────────────────────────────┘
```

### 1.1 TDP ERP Core (Plataforma)

Capa cero, inmutable y reutilizable. Contiene únicamente fundamentos de plataforma que cualquier vertical o país necesita. **No conoce** el dominio de negocio, la vertical, el país ni el cliente.

### 1.2 Professional Services Core

Servicios de dominio transversales a firmas profesionales (consultoría, contabilidad, legal, HR). Entidades como clientes comerciales, proyectos, facturación profesional, time tracking. **No conoce** país ni regulación local.

### 1.3 Vertical Modules

Módulos de dominio específico que implementan la lógica de negocio de una vertical:
- **Accounting**: asientos contables, libro mayor, cuentas, cierres, reportes financieros
- **Restaurant**: menú, comandas, cocina, POS, reservas
- **Workshop**: órdenes de trabajo, diagnóstico, inventario de taller
- **Retail**: POS, inventario, promociones, loyalty
- **Manufacturing**: BOM, órdenes de producción, MRP
- **CRM**: pipeline, leads, oportunidades
- **HR**: empleados, nómina, asistencias, talento
- **Legal**: expedientes, deadlines, documentos
- **Consulting**: engagement, time tracking, facturación por hora

### 1.4 Country / Regulation Modules

Conocimiento fiscal y regulatorio de cada país. Se activan por país y vertical:
- Venezuela: IVA, ISLR, RETIVA, Libros Legales, FORMATO (no FORDMAC)
- México: CFDI, SAT, Complementos de Pago
- Colombia: DIAN, Resolución, Factura Electrónica
- Argentina: ARCA, Ingresos Brutos, SIRCREB

### 1.5 Client Implementations

Cada cliente es una aplicación que declara:
- Qué verticales usa
- Qué país/regulación aplica
- Qué módulos del core activa
- Qué personalizaciones propias tiene

No toca el Core. No toca la vertical. Solo configura y extiende.

---

## 2. Qué Pertenece al Core (Plataforma)

| Componente | Responsabilidad |
|---|---|
| **auth** | Autenticación (email/password, SSO, 2FA, magic link, OAuth). No conoce roles ni permisos de negocio. |
| **users** | Identidad de persona. Datos biométricos básicos, contacto, preferencias. No tiene rol de negocio. |
| **roles** | Definición de roles como colecciones de permisos. Genérico. `{id, name, permissions[]}`. |
| **permissions** | Permisos atómicos como strings. Evaluación pura (can, canAny, canAll). Sin semántica de negocio. |
| **organizations** | Entidad jurídica o unidad organizativa. Jerarquía padre-hijo. Multi-nivel. |
| **clients** | Cliente comercial (persona o empresa) del Professional Services Core. NO es un usuario del sistema. |
| **companies** | Empresa legal (RIF/Jurídico). Una organización puede tener múltiples empresas legales. |
| **files** | Gestión de archivos: upload, download, versionado, metadata. Backend-agnóstico (S3, MinIO, local). |
| **tasks** | Tareas genéricas usuario→usuario. Asignación, estado, prioridad, deadline, comentarios. |
| **workflow engine** | Máquina de estados + transiciones + reglas. Genérica. Configurable por XML/JSON. |
| **notifications** | Canal único de notificaciones (in-app, email, SMS, push). Templateable. |
| **audit engine** | Log inmutable de todo cambio significativo. Quién, qué, cuándo, valor anterior, valor nuevo. |
| **event bus** | Pub/sub síncrono y asíncrono. Eventos tipados con schema. Permite integración débilmente acoplada. |
| **integration engine** | Conectores genéricos REST/SOAP/GraphQL. Credenciales, mapeo de campos, logging de integración. |
| **form engine** | Motor de formularios dinámicos. Campos, layouts, validación, condiciones. Renderizado headless. |
| **module registry** | Registro de todos los módulos disponibles en el ecosistema. Metadatos, dependencias, versión. |
| **menu registry** | Registro central de navegación. Items, secciones, permisos, ordenamiento. |
| **config** | Configuración genérica de la instancia. Feature flags, preferencias, valores del sistema. Clave-valor versionado. |

---

## 3. Qué NO Pertenece al Core

| Concepto | Razón |
|---|---|
| IVA Venezuela | Especificidad fiscal de un país |
| Restaurant POS | Vertical de restaurante |
| Taller mecánico | Vertical de workshop |
| Inventario específico con costing | Vertical (retail/manufacturing) |
| FORDMAC (Ford Motor) | Lógica de un cliente específico |
| Tasas de cambio BCV | País Venezuela |
| Libros contables IVA | País Venezuela |
| Nómina venezolana (LOTTT, SST) | País Venezuela + vertical HR |
| Cualquier utilidad `cnpj`, `rut`, `rfc`, `ssn` | Validación específica de país |
| Flujos de aprobación de compras | Vertical purchasing (reglas de negocio) |
| Precios, descuentos, listas | Vertical commerce |
| CRM pipeline stages | Professional Services Core o vertical CRM |
| Plantillas de contrato legal | Vertical legal |
| Presets contables (catálogo de cuentas) | Vertical accounting (pero el _motor_ de catálogo sí es Core) |

**Regla de oro:** si algo menciona una ley, un impuesto, un formato de factura local, un cliente específico, un rubro de negocio — no va en el Core.

---

## 4. Diseño de los Componentes Estratégicos

### 4.1 Multi-Firma (Organizaciones Multi-Nivel)

El Core soporta una jerarquía de organizaciones:

```
Grupo Corporativo (Holding)
├── Empresa Legal VE-1 (RIF J-XXXXXXXX-X)
│   ├── Sucursal Caracas
│   └── Sucursal Maracaibo
├── Empresa Legal VE-2 (RIF J-YYYYYYYY-Y)
│   ├── Sucursal Valencia
│   └── Sucursal Barquisimeto
└── Empresa Legal CO-1 (NIT XXXXXXXXX)
    └── Sucursal Bogotá
```

Cada nodo es una `Organization` con:
- `id`, `parentId`, `type` (group, legal, branch)
- `countries[]` — países donde opera
- `config` — settings específicos del nodo

Un usuario se autentica en el **Grupo**. Puede:
- Tener acceso a una o múltiples empresas legales
- Tener acceso a una o múltiples sucursales
- Cambiar de contexto (activeCompany, activeBranch) sin re-autenticarse

Las reglas:
- **auth** autentica contra el grupo
- **permissions** se evalúan en el contexto activo (compañía + sucursal)
- **audit** registra en qué contexto ocurrió cada acción
- **data isolation** es por empresa legal (no por grupo completo)
- El usuario puede tener distintos roles en distintas empresas

### 4.2 Cliente Comercial vs Empresa Legal

El Core distingue dos conceptos que el negocio mezcla constantemente:

**Client (comercial):**
- Entidad con la que se tiene una relación comercial
- Puede ser persona natural o jurídica
- Tiene atributos: nombre, email, teléfono, dirección
- Puede ser `type: "person" | "company"`
- Un cliente `type: "company"` se puede vincular a una `Company` legal, pero no es obligatorio
- El mismo cliente puede comprarle a múltiples `Company` del sistema

**Company (legal):**
- Entidad jurídica real con RIF/NIT/RFC
- Tiene obligaciones fiscales en uno o más países
- Es quien emite facturas
- Pertenece a una `Organization` (jerarquía multi-firma)
- Una `Company` puede tener muchos `Client` asociados

**Mapping:**
```
Client (comercial)                    Company (legal)
─────────────────                    ────────────────
id: "cli_001"                        id: "comp_001"
name: "Distribuidora López"          legalName: "Distribuidora López C.A."
type: "company"                      taxId: "J-XXXXXXXX-X"
primaryContact: "pedro@lopez.com"    country: "VE"
                                     address: "Av. Principal, Caracas"
                                     ────────────────
Si type="company",                    Es quien emite facturas y
puede tener legalId→comp_001         declara impuestos
```

### 4.3 Expediente Empresa (Company Dossier)

Cada Company tiene un expediente digital que agrupa:

- **Datos fiscales**: RIF/NIT/RFC, régimen, actividad económica (CAIV, CIIU, NAICS)
- **Representantes legales**: personas autorizadas, documentos, vigencia
- **Accionistas / socios**: participación, tipo de persona
- **Documentos**: acta constitutiva, RIF, certificados, poderes
- **Contactos**: dirección fiscal, dirección comercial, teléfonos
- **Configuración contable**: catálogo de cuentas, plan contable, periodo fiscal
- **Obligaciones**: qué declaraciones debe presentar, periodicidad
- **Historial de cambios**: audit trail completo del expediente

El expediente NO es una tabla única. Es un agregado de datos de múltiples subsistemas orquestados por el Core, donde cada vertical aporta sus piezas.

### 4.4 Expediente Persona (Person Dossier)

Cada usuario del sistema puede tener un expediente personal:

- **Datos personales**: nombres, cédula/pasaporte, fecha de nacimiento
- **Contacto**: email, teléfono, dirección
- **Roles**: en qué organizaciones tiene acceso, con qué rol
- **Empleo**: empresa donde trabaja, cargo, fecha de ingreso (lo aporta vertical HR)
- **Documentos**: currículum, títulos, certificaciones
- **Preferencias**: idioma, timezone, notificaciones, tema UI
- **Tokens**: refresh tokens, device fingerprints, sesiones activas
- **Audit trail**: cambios en sus datos

La Persona es la identidad digital unificada. Un usuario puede ser empleado en una empresa, contratista en otra, y cliente en una tercera — todos con el mismo ID de persona.

### 4.5 Workflow Engine Genérico

**Qué NO es:** un workflow de compras, un flujo de aprobación de facturas, un proceso de onboarding.

**Qué SÍ es:** una máquina de estados genérica que cualquier módulo puede instanciar.

```
WorkflowDefinition:
  id: string
  name: string
  states: State[]
  transitions: Transition[]
  rules: Rule[]

State:
  id: string
  label: string
  type: "initial" | "intermediate" | "final" | "error"

Transition:
  from: string (state id)
  to: string (state id)
  name: string
  guards: Guard[]
  actions: Action[]
  permissions: string[]  // qué permiso se necesita para ejecutar esta transición

Guard:
  type: "role" | "condition" | "hook" | "async"
  config: Record<string, any>

Action:
  type: "notify" | "webhook" | "audit" | "assign" | "timer"
  config: Record<string, any>

Rule:
  type: "timeout" | "escalation" | "autoTransition"
  config: Record<string, any>
```

**Uso:**
```typescript
// Un módulo de accounting crea su workflow
const invoiceWorkflow = workflowEngine.createDefinition({
  name: "Factura Contable",
  states: [
    { id: "borrador", label: "Borrador", type: "initial" },
    { id: "revisado", label: "Revisado", type: "intermediate" },
    { id: "contabilizado", label: "Contabilizado", type: "final" },
    { id: "anulado", label: "Anulado", type: "final" },
  ],
  transitions: [
    {
      from: "borrador", to: "revisado",
      guards: [{ type: "role", config: { role: "contador" } }],
      actions: [{ type: "audit", config: { detail: "factura revisada" } }],
    },
  ],
})
```

El workflow engine no importa nada del dominio. Solo evalúa estados, transiciones, guards.

### 4.6 Form Engine Genérico

**Qué NO es:** un formulario de IVA, un formulario de registro de cliente, un formulario de factura.

**Qué SÍ es:** un motor que dado un schema JSON, renderiza un formulario, recolecta datos, valida y emite eventos.

```
FormSchema:
  id: string
  fields: FormField[]
  layout: FormLayout
  validation: ValidationRule[]
  conditions: Condition[]

FormField:
  name: string
  type: "text" | "number" | "date" | "select" | "multiselect" |
         "autocomplete" | "textarea" | "checkbox" | "radio" |
         "file" | "relation" | "dynamic"
  label: string
  required: boolean
  placeholder?: string
  defaultValue?: any
  options?: { label: string; value: any }[]
  validation?: ValidationRule[]
  visibility?: Condition
  config?: Record<string, any>

FormLayout:
  sections: FormSection[]

FormSection:
  title?: string
  columns: number  // 1, 2, 3
  fields: string[]  // references to FormField.name
```

**Uso desde un módulo:**
```typescript
// vertical/accounting define el formulario de asiento contable
const journalEntryForm: FormSchema = {
  id: "journal-entry",
  fields: [
    { name: "date", type: "date", label: "Fecha", required: true },
    { name: "description", type: "textarea", label: "Descripción" },
    { name: "lines", type: "dynamic", label: "Líneas",
      config: { minItems: 2, template: { account: {...}, debit: {...}, credit: {...} } } },
  ],
  layout: { sections: [{ title: "Encabezado", columns: 2, fields: ["date", "description"] }] },
}
```

El form engine es headless. Renderiza en React, Vue o Angular según el adapter. Produce un evento `form:submitted` con los datos validados.

### 4.7 Event Bus

```
Bus (singleton)
├── publish(event: Event): void
├── subscribe(eventType: string, handler: Handler): Subscription
└── pipe(eventType: string, target: "webhook" | "queue" | "log")

Event:
  id: string (UUID)
  type: string (namespaced, ej: "core.user.created", "accounting.invoice.posted")
  timestamp: ISO8601
  source: string (módulo que emite)
  actor: string (userId que provocó el evento)
  context: { organizationId, companyId, branchId }
  data: Record<string, any>
  version: number (schema version del payload)
```

**Reglas:**
- Los eventos son **inmutables** una vez publicados
- El bus es **asíncrono** (por defecto) con opción síncrona para operaciones transaccionales
- Handlers no pueden mutar el evento
- El bus persiste eventos fallidos en una cola DLQ (dead letter queue)
- Cualquier módulo puede publicar y suscribirse sin conocerse
- Integraciones externas se conectan via `pipe` (webhook, cola)

**Ejemplo de uso:**
```typescript
// core: cuando se crea un usuario
eventBus.publish({
  type: "core.user.created",
  data: { userId, email, organizationId },
})

// vertical/accounting: necesita abrir expediente al crear usuario
eventBus.subscribe("core.user.created", async (event) => {
  await accountingService.openFiscalProfile(event.data.userId)
})

// country/ve: necesita asignar regimen IVA
eventBus.subscribe("core.user.created", async (event) => {
  await veService.assignDefaultIvaRegime(event.data.userId)
})
```

### 4.8 Audit Engine

Cada operación que modifica estado de negocio DEBE pasar por el audit engine.

```
AuditEntry:
  id: UUID
  timestamp: ISO8601
  actor: { userId, personName, role }
  action: "create" | "update" | "delete" | "transition" | "export" | "login"
  resource: { type: string, id: string }  // ej: { type: "invoice", id: "inv-001" }
  context: { organizationId, companyId, branchId }
  diff: { before: Record<string, any>, after: Record<string, any> }
  metadata: Record<string, any>  // IP, user-agent, requestId
  immutable: true  // nunca se borra, nunca se edita
```

**Mecanismo:**
- El audit engine es un **middleware** en el event bus y en los domain services
- Cualquier `update` en el dominio genera automáticamente un diff
- Los diffs son en columnas, no en blob (permite query: "quién cambió el RIF de esta empresa")
- El engine soporta retención configurable por tipo de recurso
- Los datos de auditoría viven en almacenamiento separado (tabla de append-only o WAL)

### 4.9 Integration Engine

Conectores declarativos para sistemas externos.

```
IntegrationDefinition:
  id: string
  name: string
  provider: "rest" | "soap" | "graphql" | "grpc"
  baseUrl: string
  auth:
    type: "apiKey" | "basic" | "oauth2" | "bearer"
    credentialsRef: string  // referencia a vault de credenciales
  endpoints: Endpoint[]
  rateLimit: { maxPerMinute, retryStrategy }
  errorHandling: { retryCount, fallbackAction, notifyOnFailure }

Endpoint:
  path: string
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"
  requestMapping?: MappingRule[]
  responseMapping?: MappingRule[]
  cache?: { ttl, strategy }

MappingRule:
  source: string  // JSON path en el modelo interno
  target: string  // JSON path en el modelo externo
  transform?: "uppercase" | "dateFormat" | "currency" | "custom"
```

**Uso:**
- SRI Ecuador: REST connector con mapping de factura electrónica
- BCV: REST connector con caching para tasa de cambio
- Ford API: SOAP connector con transformación de datos
- WhatsApp Cloud API: REST connector con rate limiting

El integration engine se conecta al event bus: puede escuchar eventos y llamar APIs, o recibir webhooks y publicar eventos.

### 4.10 Plugin Engine

Mecanismo de extensión del Core sin modificar su código.

```
PluginManifest:
  id: string
  name: string
  version: semver
  type: "hook" | "replacement" | "enhancement"
  extends: string  // qué punto de extensión extiende
  hooks: PluginHook[]
  dependencies: string[]  // otros plugins requeridos

PluginHook:
  point: string  // ej: "auth:afterLogin", "workflow:beforeTransition"
  handler: string  // referencia al handler
  priority: number
```

**Puntos de extensión predefinidos en el Core:**
- `auth:afterLogin` — después de login exitoso
- `workflow:beforeTransition` — antes de ejecutar una transición
- `workflow:afterTransition` — después de ejecutar una transición
- `form:beforeRender` — antes de renderizar un formulario
- `form:afterSubmit` — después de enviar un formulario
- `audit:beforePersist` — antes de guardar una entrada de auditoría
- `event:beforePublish` — antes de publicar un evento
- `integration:beforeCall` — antes de llamar un endpoint externo
- `menu:build` — para agregar/quitar items del menú

**Lo que un plugin puede hacer:**
1. Registrar nuevas rutas, menús, permisos
2. Extender schemas de formularios
3. Agregar validaciones antes/después de operaciones
4. Conectar handlers a eventos del bus
5. Reemplazar implementaciones del Core (con precaución)

**Lo que un plugin NO puede hacer:**
1. Modificar código del Core en disco
2. Romper el contrato de tipos del Core
3. Acceder a datos de otros plugins sin pasar por el bus

---

## 5. Cómo se Monta ACAD Accounting Venezuela

ACAD Accounting Venezuela es la **primera implementación de cliente** sobre esta arquitectura.

```
┌──────────────────────────────────────────────────────────────────────┐
│  ACAD ACCOUNTING VENEZUELA (Client Implementation)                   │
│  ┌──────────────────────────────────────────────────────────────────┐│
│  │  Config: vertical="accounting", country="VE"                     ││
│  │  Activated: accounting-ve module                                 ││
│  │  Custom: reportes IVA, Libros Legales, FORMATO, declaraciones   ││
│  └──────────────────────────────────────────────────────────────────┘│
├──────────────────────────────────────────────────────────────────────┤
│  COUNTRY VE: IVA, ISLR, RETIVA, Libros Legales, BCV, Providencia    │
├──────────────────────────────────────────────────────────────────────┤
│  VERTICAL ACCOUNTING: asientos, cuentas, cierres, reportes          │
├──────────────────────────────────────────────────────────────────────┤
│  PROFESSIONAL SERVICES CORE: clients, projects, time tracking       │
├──────────────────────────────────────────────────────────────────────┤
│  TDP ERP CORE: todo lo de la sección 2                              │
└──────────────────────────────────────────────────────────────────────┘
```

**Lo que ACAD importa del Core:**
- `core/auth` — login, 2FA, sesiones
- `core/users` — quiénes usan el sistema
- `core/roles` — contador, administrador, auditor, gerente
- `core/permissions` — `can("accounting.invoice.post")`
- `core/organizations` — firma contable con múltiples clientes
- `core/clients` — empresas a las que se les lleva contabilidad
- `core/companies` — datos fiscales de cada cliente
- `core/workflow` — workflow de aprobación de asientos
- `core/form` — formularios de asiento contable, declaración
- `core/notifications` — recordatorios de vencimientos fiscales
- `core/audit` — tracking de quién modificó cada asiento
- `core/event-bus` — coordinación entre módulos
- `core/integration` — conector BCV, conector SENIAT
- `core/files` — soporte digital de facturas y documentos
- `core/menu` — navegación del sistema
- `core/modules` — activación de features

**Lo que ACAD implementa en su capa:**
- `vertical/accounting`: asientos, libro mayor, balance, P&L
- `country/ve/iva`: cálculo IVA, libro IVA compras/ventas, declaración
- `country/ve/islr`: retenciones, declaración
- `country/ve/formatos`: Libro Legal Venezuela, formatos SENIAT
- `country/ve/bcv`: tasa de cambio oficial
- `client/acad`: config, logo, colores, módulos extra, FORMATO específico

**Lo que ACAD NO hace:**
- No modifica el Core
- No mezcla lógica de país en la vertical
- No crea dependencias directas entre módulos de distinta capa

---

## 6. Roadmap Técnico-Funcional Recomendado

### Fase 1 — Fundación del Core (ahora)
*No requiere SQL definitivo*

1. **Module Registry** (existe, mejorarlo)
   - Agregar dependencias entre módulos
   - Agregar versión semántica
   - Agregar metadatos de país/vertical

2. **Menu Registry** (existe, mejorarlo)
   - Desacoplar del ModuleLoader
   - Permitir que módulos externos registren menús dinámicamente

3. **Permission Engine** (existe, expandirlo)
   - Agregar permisos con contexto (organización, compañía)
   - Agregar evaluación jerárquica

4. **Organization Tree** (nuevo)
   - Modelar holding → empresa → sucursal
   - Context switching en sesión

5. **Event Bus** (nuevo)
   - Tipado de eventos
   - Publicación síncrona y asíncrona
   - DLQ y retry

6. **Audit Engine** (nuevo)
   - Middleware sobre domain services
   - Diff automático en updates
   - Query por recurso, actor, tiempo

### Fase 2 — Motores Genéricos

7. **Workflow Engine** (nuevo)
   - Definición declarativa de workflows
   - Evaluación de guards y acciones
   - Integración con event bus

8. **Form Engine** (nuevo)
   - Schema-driven form rendering (headless)
   - Validación declarativa
   - Eventos de ciclo de vida

9. **Integration Engine** (nuevo)
   - Conectores REST declarativos
   - Mapeo de campos
   - Rate limiting y retry

10. **Plugin Engine** (nuevo)
    - Hook system en puntos clave del Core
    - Carga dinámica de plugins
    - Aislamiento entre plugins

### Fase 3 — Professional Services Core

11. **Client Management** (nuevo, no confundir con Users)
    - Persona y empresa comercial
    - Expediente completo
    - Vinculación con companies legales

12. **Task Engine** (nuevo)
    - Tareas genéricas con workflow
    - Asignación a personas o roles

13. **File Manager** (nuevo)
    - Upload/download con versionado
    - Integración con audit engine
    - Backend agnóstico

### Fase 4 — Vertical Accounting + Country VE

14. **Vertical: Accounting Core**
    - Catálogo de cuentas (motor, no preset)
    - Asientos contables (doble entrada)
    - Libro mayor, balance, P&L
    - Periodos contables, cierres

15. **Country: Venezuela**
    - IVA (cálculo, libro compras/ventas)
    - ISLR (retenciones, declaración)
    - RETIVA
    - BCV integration
    - Libros Legales Venezuela

16. **Client: ACAD Accounting**
    - Config de la firma
    - Dashboard de clientes contables
    - Reportes específicos ACAD
    - Workflows de aprobación propios

### Fase 5 — SQL Definitivo

**Esto debe existir ANTES de crear el SQL definitivo:**

- [x] Module Registry con todas las verticales identificadas
- [x] Organization Tree completo con multi-nivel
- [x] Distinción clara entre Client (comercial) y Company (legal)
- [x] Event Bus con todos los eventos del dominio identificados
- [x] Workflow Engine con los workflows de cada vertical mapeados
- [x] Form Engine con los formularios de cada vertical mapeados
- [x] Audit Engine con los recursos auditables identificados
- [x] Integration Engine con los conectores externos identificados
- [x] Plugin Engine con los puntos de extensión identificados
- [ ] **Catálogo de cuentas contable base** (preset Venezuela)
- [ ] **Mapa de impuestos Venezuela** (IVA, ISLR, RETIVA)
- [ ] **Formato de Libros Legales Venezuela**
- [ ] **Workflows contables** (cierre mensual, aprobación de asientos)
- [ ] **Permisos y roles del contador venezolano**

Solo cuando el modelo conceptual de cada capa esté completo y validado, se procede a diseñar las tablas PostgreSQL.

**El SQL no debe diseñarse desde cero. Debe ser la proyección natural de esta arquitectura funcional.**

---

## Apéndice A: Reglas de Dependencia Entre Capas

| Capa | Puede importar de | NO puede importar de |
|---|---|---|
| TDP ERP Core | — (solo stdlib) | Ninguna otra capa |
| Professional Services Core | Core | Vertical, Country, Client |
| Vertical Modules | Core, Professional Services | Country, Client |
| Country/Regulation | Core, Professional Services, Vertical | Client |
| Client Implementations | Todas las anteriores | — |

## Apéndice B: Principio de Diseño Definitivo

> El Core es el sistema operativo del ERP.
> Las verticales son los programas de oficina.
> Los módulos de país son los teclados localizados.
> Las implementaciones de cliente son los documentos que el usuario escribe.
