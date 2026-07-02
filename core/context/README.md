# CoreContext

Contexto global del Core para centralizar estado compartido.

## Estructura

```
core/context/
  CoreContext.tsx   → Context, Provider, tipos
  useCore.ts        → Hook para consumir el contexto
  README.md
```

## Uso

```tsx
import { CoreProvider } from "./core/context/CoreContext";

<CoreProvider>
  <App />
</CoreProvider>
```

```tsx
import { useCore } from "./core/context/useCore";

const { user, userRole, permissions, loading, logout } = useCore();
```

## Estado actual (fase 1)

| Propiedad       | Tipo               | Descripción                        |
|-----------------|--------------------|------------------------------------|
| `user`          | `any`              | Usuario autenticado                |
| `userRole`      | `string \| null`   | Rol del usuario                    |
| `permissions`   | `any`              | Permisos del usuario               |
| `loading`       | `boolean`          | Estado de carga inicial            |
| `activeBranch`  | `string \| null`   | Sucursal activa (reservado)        |
| `activeCompany` | `string \| null`   | Compañía activa (reservado)        |
| `logout`        | `() => void`       | Cierra sesión y limpia estado      |

## Convención de nombres

- `user` representa el usuario autenticado actual.
- `session` es **término legacy** heredado de Supabase. No debe usarse en código nuevo del Core.
- App.tsx puede usar temporalmente el alias `const { user: session, setUser: setSession } = useCore()` como puente legacy, pero las futuras migraciones deben usar `user` / `currentUser`, no `session`.

## Próximas fases

Migrar progresivamente el estado global desde App.tsx hacia CoreProvider.
