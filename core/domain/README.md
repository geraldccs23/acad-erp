# core/domain

Servicios de dominio del Core. Aquí vivirá la lógica de negocio que hoy está en `services/dbService.ts`.

## Responsabilidad

- Cada archivo representa un dominio de negocio (inventario, ventas, compras, CRM, etc.).
- Orquestan llamadas a `core/api` y aplican lógica de negocio pura.
- Son agnósticos al framework de UI (no importan React, no importan hooks).

## Reglas

- Solo importan de `core/api` y `core/shared`.
- Nunca importan de `services/dbService.ts`, `services/supabase.ts` o cualquier módulo de React.
- Nunca llaman a Supabase directamente.
- Son funciones `async` puras: reciben datos, los procesan, devuelven resultados.
