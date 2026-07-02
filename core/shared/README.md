# core/shared

Utilidades y tipos compartidos del Core.

## Contenido esperado

- `types.ts` — interfaces del dominio (Product, Supplier, SalesLine, etc.). Migrará desde `types.ts` raíz.
- `dateUtils.ts` — `toLocalDateStr`, `utcToLocalStr` y otras utilidades de fecha.
- `branchUtils.ts` — mapeo de sucursales (01 → Boleita, 03 → Sabana Grande).
- `productMapper.ts` — parseo de códigos de producto (migrará desde `services/productMapper.ts`).
- `errors.ts` — clases de error tipadas del Core.

## Reglas

- Solo depende de la stdlib de TypeScript/JavaScript.
- No depende de React, Supabase, ni ningún servicio externo.
