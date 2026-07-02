# CoreLayout

Componente de layout principal del Core.

## Props

| Prop             | Tipo              | Descripción                              |
|------------------|-------------------|------------------------------------------|
| `children`       | `React.ReactNode` | Contenido principal de la página.        |
| `sidebar`        | `React.ReactNode` | Contenido del sidebar (logo, nav, user). |
| `header`         | `React.ReactNode` | Contenido del header (título, badges).   |
| `isSidebarOpen`  | `boolean`         | Controla si el sidebar está visible.     |
| `onCloseSidebar` | `() => void`      | Callback al cerrar sidebar (backdrop).   |

## Uso

```tsx
import CoreLayout from "./core/layout/CoreLayout";

<CoreLayout
  sidebar={sidebarContent}
  header={headerContent}
  isSidebarOpen={isSidebarOpen}
  onCloseSidebar={() => setIsSidebarOpen(false)}
>
  <YourPage />
</CoreLayout>
```

## Responsabilidad

- Únicamente estructura visual (sidebar container, header container, main wrapper).
- No conoce páginas, módulos, roles ni permisos.
- Todo el contenido se inyecta vía props.
