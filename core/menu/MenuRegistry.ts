/**
 * Menu Registry for TDP ERP Core 2.0.
 *
 * Defines the navigation structure for the sidebar. Each module
 * can register its menu sections and items here. The registry is
 * consumed by CoreSidebar to render the navigation tree.
 *
 * Menu availability follows module enablement: if a module is
 * disabled in config, its menu items are filtered out.
 */

import type { ModuleKey } from "../../modules/registry";
import { getEnabledModules } from "../modules/ModuleLoader";

export interface MenuItemDefinition {
  /** Unique identifier for this menu item */
  id: string;
  /** Human-readable label shown in the sidebar */
  label: string;
  /** View identifier passed to App.tsx for page switching */
  view: string;
  /** Module this item belongs to (used for enablement filtering) */
  moduleKey: ModuleKey;
  /** Optional permission required to see this item */
  permission?: string;
  /** Display order within its section (lower = first) */
  order: number;
}

export interface MenuSectionDefinition {
  /** Unique identifier for this section */
  id: string;
  /** Section title shown in the sidebar */
  title: string;
  /** Items in this section */
  items: MenuItemDefinition[];
}

/**
 * Central menu registry.
 *
 * Populated by modules or by the app shell. Each entry is a
 * section containing menu items. The registry starts empty;
 * sections and items are added as modules are migrated from
 * the hardcoded sidebar.
 */
export const MenuRegistry: MenuSectionDefinition[] = [];

/**
 * Returns menu sections filtered by enabled modules and sorted
 * by item order.
 *
 * @param configModules - Module enablement flags from config/modules.ts
 * @returns Filtered and sorted menu sections
 */
export function getMenuSections(
  configModules: Partial<Record<ModuleKey, boolean>>,
): MenuSectionDefinition[] {
  const enabledModules = getEnabledModules(configModules);
  const enabledKeys = new Set<ModuleKey>(enabledModules.map((m) => m.id));

  return MenuRegistry
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => enabledKeys.has(item.moduleKey))
        .sort((a, b) => a.order - b.order),
    }))
    .filter((section) => section.items.length > 0);
}
