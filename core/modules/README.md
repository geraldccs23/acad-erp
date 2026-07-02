# Module Loader

Capa de consumo del sistema de módulos del Core.

## Arquitectura

```
Registry = definición
Loader  = consumo
App     = cliente
```

- **Registry** (`modules/registry.ts`) — define metadatos de cada módulo (id, name, description, category, enabledByDefault).
- **Loader** (`core/modules/ModuleLoader.ts`) — expone una API limpia (`getModules`, `getModule`, `getEnabledModules`) que consume el registry. Es la única vía por la que el Core debe acceder a los módulos.
- **App** (App.tsx y páginas) — cliente final que usa el Loader para determinar qué módulos están disponibles y habilitados.

## API

| Función             | Retorno                          | Descripción                            |
|---------------------|----------------------------------|----------------------------------------|
| `getModules()`      | `ModuleDefinition[]`             | Todos los módulos del registro         |
| `getModule(id)`     | `ModuleDefinition \| undefined`  | Un módulo por su id                    |
| `getEnabledModules(config)` | `ModuleDefinition[]`     | Módulos habilitados según la config    |

## Responsabilidad

- No conoce React.
- No conoce páginas.
- No conoce permisos.
- Solo maneja metadatos de módulos.
