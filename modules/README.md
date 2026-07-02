# modules

Feature modules del ERP. Cada módulo es autocontenido y se activa mediante `config/modules.ts`.

## Principios

- **Feature modules** — agrupan UI, lógica de presentación y orquestación de servicios de dominio por funcionalidad (ej. `sales/`, `inventory/`, `crm/`).
- **Activables por configuración** — `config/modules.ts` define qué módulos están habilitados para el cliente actual.
- **Dependen del Core** — importan servicios de dominio desde `core/domain/`.
- **No se anidan** — cada módulo es independiente; no hay dependencias entre módulos.

## Estructura esperada

```
modules/
├── sales/
│   ├── pages/
│   │   ├── SalesNE.tsx
│   │   ├── Income.tsx
│   │   └── SalesDashboard.tsx
│   └── index.ts
├── inventory/
│   ├── pages/
│   │   ├── Inventory.tsx
│   │   └── WarehouseManagement.tsx
│   └── index.ts
└── registry.ts   ← Registro central de módulos
```
