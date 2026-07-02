# Menu Registry

Define la estructura de navegación del sidebar. Cada módulo puede registrar sus secciones e ítems de menú.

## Arquitectura

```
ModuleRegistry = módulos (feature flags)
MenuRegistry   = navegación (sidebar)
CoreSidebar    = render (consume MenuRegistry)
```

- **ModuleRegistry** (`modules/registry.ts`) — define qué módulos existen y si están habilitados.
- **MenuRegistry** (`core/menu/MenuRegistry.ts`) — define los ítems de navegación, asociados a un módulo y a una vista.
- **CoreSidebar** (`core/layout/CoreSidebar.tsx`) — consumirá el MenuRegistry para renderizar el menú dinámicamente (fase posterior).

## API

| Exportación              | Tipo                              | Descripción                                     |
|--------------------------|-----------------------------------|-------------------------------------------------|
| `MenuItemDefinition`     | `interface`                       | Ítem individual del menú                        |
| `MenuSectionDefinition`  | `interface`                       | Sección que agrupa ítems                        |
| `MenuRegistry`           | `MenuSectionDefinition[]`         | Registro central de secciones/ítems             |
| `getMenuSections(config)`| `MenuSectionDefinition[]`         | Secciones filtradas por módulos habilitados     |

### MenuItemDefinition

| Campo        | Tipo        | Descripción                                    |
|--------------|-------------|------------------------------------------------|
| `id`         | `string`    | Identificador único del ítem                   |
| `label`      | `string`    | Texto visible en el sidebar                    |
| `view`       | `string`    | Identificador de vista para page switching     |
| `moduleKey`  | `ModuleKey` | Módulo al que pertenece (para filtrado)        |
| `permission` | `string`    | Permiso opcional requerido para mostrar el ítem |
| `order`      | `number`    | Orden de aparición dentro de la sección        |

## Responsabilidad

- No conoce React.
- No conoce páginas.
- No conoce CoreSidebar.
- Solo maneja metadatos de navegación.
- Depende de ModuleLoader para conocer módulos habilitados.
