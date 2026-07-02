import {
  ModuleRegistry,
  type ModuleDefinition,
  type ModuleKey,
  getEnabledModules as getEnabledFromRegistry,
} from "../../modules/registry";

export function getModules(): ModuleDefinition[] {
  return [...ModuleRegistry];
}

export function getModule(id: ModuleKey): ModuleDefinition | undefined {
  return ModuleRegistry.find((m) => m.id === id);
}

export function getEnabledModules(
  configModules: Partial<Record<ModuleKey, boolean>>,
): ModuleDefinition[] {
  return getEnabledFromRegistry(configModules);
}
