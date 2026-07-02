# shared/utils

Utilidades de presentación compartidas entre módulos.

## Diferencia con core/shared

| Ubicación | Propósito | Ejemplos |
|-----------|-----------|----------|
| `core/shared/` | Lógica de dominio pura (sin React) | `dateUtils`, `branchUtils` |
| `shared/utils/` | Formateo para UI, validación de formularios | `currencyFormatter`, `validators` |

## Contenido esperado

- `formatters.ts` — formato de moneda, fechas locales, números
- `validators.ts` — validación de formularios (RIF, cédula, teléfono)
- `constants.ts` — constantes de UI (colores, tamaños, etc.)
