# TDP ERP Core

Capa protegida del framework. Nunca debe conocer al cliente.

## Principios

- **No conoce clientes** — ningún identificador, logo, nombre o configuración de un cliente específico debe existir aquí.
- **No depende de React** — el core es puramente lógica de dominio y transporte.
- **No depende de Supabase** — toda comunicación con datos es via `apiClient` hacia el backend Node.
- **Es reutilizable** — debe poder importarse desde cualquier implementación ERP (ACAD, Motocadena, RG7, etc.).

## Estructura

```
core/
├── api/          ← Cliente HTTP / PostgREST
├── domain/       ← Servicios de dominio (sin React, sin Supabase)
├── shared/       ← Utilidades puras del Core
└── index.ts      ← Barrel export
```

## Reglas

- `core/` solo importa de `core/`.
- `core/` nunca importa de `modules/`, `shared/` (el shared de UI), ni `config/`.
