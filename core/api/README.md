# core/api

Cliente HTTP y abstracción de transporte para comunicación con el backend.

## Responsabilidad

- Proveer un cliente tipado para comunicarse con `server.cjs` (Express) y futuros endpoints PostgREST.
- Actualmente `services/apiClient.ts` es el candidato a migrar aquí.
- En el futuro podría incluir: WebSocket client, query builder tipado, manejo de reintentos y caché.

## Reglas

- No contiene lógica de negocio.
- Solo define cómo se hacen las peticiones HTTP.
- Depende únicamente de `core/shared/types.ts`.
