# shared/ui

Componentes de UI reutilizables entre módulos.

## Contenido esperado

- `Layout.tsx` — estructura principal de la app (sidebar + navbar + contenido)
- `Sidebar.tsx` — navegación lateral
- `Navbar.tsx` — barra superior
- `DataTable.tsx` — tabla genérica con paginación
- `Modal.tsx` — modal genérico
- `LoadingSpinner.tsx` — indicador de carga
- `BranchSelector.tsx` — selector de sucursal
- `DateRangePicker.tsx` — selector de rango de fechas
- `SearchInput.tsx` — input de búsqueda con debounce

Actualmente estos componentes están inline en `App.tsx` o en cada página. Se extraerán aquí durante la migración.
