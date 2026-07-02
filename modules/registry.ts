/**
 * Module registry for TDP ERP Core 2.0.
 *
 * Central registry of all feature modules. Each module defines its
 * identity, capabilities, and activation requirements.
 *
 * Module availability is determined by config/modules.ts.
 * If a module is not listed in the config, `enabledByDefault` applies.
 */

export type ModuleKey =
  | 'dashboard'
  | 'users'
  | 'settings'
  | 'crm'
  | 'inventory'
  | 'purchases'
  | 'sales'
  | 'support'
  | 'accounting'
  | 'payroll'
  | 'restaurant'
  | 'workshop'
  | 'logistics';

export type ModuleCategory =
  | 'core'
  | 'commerce'
  | 'financial'
  | 'logistics'
  | 'vertical';

export interface ModuleDefinition {
  /** Unique identifier, matches the key in config/modules.ts */
  id: ModuleKey;
  /** Human-readable name */
  name: string;
  /** Short description of what the module provides */
  description: string;
  /** Whether the module is enabled when not specified in config */
  enabledByDefault: boolean;
  /** Functional category for grouping in UI */
  category: ModuleCategory;
}

/**
 * The module registry.
 *
 * Populated with all known modules. A module's final enabled state
 * is determined by config/modules.ts at runtime (see getEnabledModules).
 */
export const ModuleRegistry: ModuleDefinition[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    description: 'Panel principal con métricas y resúmenes del negocio',
    enabledByDefault: true,
    category: 'core',
  },
  {
    id: 'users',
    name: 'Usuarios',
    description: 'Gestión de usuarios, roles y permisos',
    enabledByDefault: true,
    category: 'core',
  },
  {
    id: 'settings',
    name: 'Configuración',
    description: 'Ajustes del sistema, tasa de cambio y preferencias',
    enabledByDefault: true,
    category: 'core',
  },
  {
    id: 'crm',
    name: 'CRM',
    description: 'Gestión de clientes, WhatsApp e instancias de mensajería',
    enabledByDefault: true,
    category: 'commerce',
  },
  {
    id: 'inventory',
    name: 'Inventario',
    description: 'Control de stock, movimientos de almacén y productos',
    enabledByDefault: true,
    category: 'commerce',
  },
  {
    id: 'purchases',
    name: 'Compras',
    description: 'Órdenes de compra, recepción y cuentas por pagar',
    enabledByDefault: true,
    category: 'commerce',
  },
  {
    id: 'sales',
    name: 'Ventas',
    description: 'Punto de venta, ingresos, notas de entrega y comisiones',
    enabledByDefault: true,
    category: 'commerce',
  },
  {
    id: 'support',
    name: 'Soporte',
    description: 'Tickets de soporte y comunicación con el equipo técnico',
    enabledByDefault: true,
    category: 'commerce',
  },
  {
    id: 'accounting',
    name: 'Contabilidad',
    description: 'Libros contables, asientos y reportes financieros',
    enabledByDefault: false,
    category: 'financial',
  },
  {
    id: 'payroll',
    name: 'Nómina',
    description: 'Gestión de empleados, asistencias y cálculo de nómina',
    enabledByDefault: false,
    category: 'financial',
  },
  {
    id: 'restaurant',
    name: 'Restaurante',
    description: 'Menú, cocina, comandas y dashboard de restaurante',
    enabledByDefault: false,
    category: 'vertical',
  },
  {
    id: 'workshop',
    name: 'Taller',
    description: 'Órdenes de trabajo, diagnóstico y gestión de taller',
    enabledByDefault: false,
    category: 'vertical',
  },
  {
    id: 'logistics',
    name: 'Logística',
    description: 'Envíos nacionales, entregas y dashboard logístico',
    enabledByDefault: false,
    category: 'logistics',
  },
];

/**
 * Filters the registry to return only modules enabled for the current tenant.
 *
 * Priority:
 *  1. configModules[id] === true  → enabled
 *  2. configModules[id] === false → disabled
 *  3. id not in configModules     → falls back to enabledByDefault
 *
 * @param configModules - Module flags from config/modules.ts
 * @returns Array of enabled ModuleDefinition
 */
export function getEnabledModules(
  configModules: Partial<Record<ModuleKey, boolean>>,
): ModuleDefinition[] {
  return ModuleRegistry.filter((m) => {
    if (m.id in configModules) {
      return configModules[m.id] === true;
    }
    return m.enabledByDefault;
  });
}
