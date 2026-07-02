# Permission Engine

Motor de evaluación de permisos del Core. Funciona exclusivamente sobre arrays de permisos.

## Arquitectura

```
CoreContext
     │
     ▼
PermissionEngine
     │
     ├──► Sidebar (filtra ítems visibles)
     ├──► Router  (bloquea acceso a vistas)
     └──► Pages   (controla acciones internas)
```

- **CoreContext** — provee el array de permisos del usuario autenticado.
- **PermissionEngine** — evalúa si un permiso (o conjunto) está presente.
- **Sidebar / Router / Pages** — consumen el engine para decidir visibilidad y acceso.

## API

| Exportación    | Tipo                        | Descripción                                    |
|----------------|-----------------------------|------------------------------------------------|
| `Permission`   | `string`                    | Tipo alias para un permiso individual          |
| `PermissionSet`| `Permission[]`              | Array de permisos                              |
| `can()`        | `(p, set) => boolean`       | Un permiso específico está en el set?          |
| `canAny()`     | `(set, []) => boolean`      | Al menos uno de los requeridos está presente?  |
| `canAll()`     | `(set, []) => boolean`      | Todos los requeridos están presentes?          |

## Responsabilidad

- No conoce usuarios.
- No conoce React.
- No conoce módulos.
- Solo evalúa permisos sobre arrays.
