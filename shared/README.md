# shared

Recursos compartidos entre módulos. No es parte del Core protegido.

## Diferencia con core/shared

| Capa | Contenido | Dependencias |
|------|-----------|-------------|
| `core/shared/` | Utilidades puras del dominio (tipos, fechas, mapeo de sucursales) | Solo stdlib |
| `shared/` | UI, hooks, utilidades de presentación | React, librerías UI |

## Estructura

```
shared/
├── ui/       ← Componentes reutilizables (Layout, Sidebar, DataTable, etc.)
├── hooks/    ← Custom hooks (useAuth, useBranch, usePagination)
└── utils/    ← Utilidades de presentación (formatters, validators)
```
