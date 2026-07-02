export const SystemConfig = {
  tenant: "core",
  locale: "es-VE",
  timezone: "America/Caracas",
  currency: "USD",
  apiUrl: import.meta.env.VITE_API_URL || "/api",
  demoDomain: "tdp.local",
} as const;
