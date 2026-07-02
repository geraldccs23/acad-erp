import { AppConfig } from "./app";
import { CompanyConfig } from "./company";
import { SystemConfig } from "./system";
import { ThemeConfig } from "./theme";
import { ModulesConfig } from "./modules";

export const Config = {
  app: AppConfig,
  company: CompanyConfig,
  system: SystemConfig,
  theme: ThemeConfig,
  modules: ModulesConfig,
} as const;
