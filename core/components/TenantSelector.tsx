import React from "react";
import { Building2, ChevronDown, Check } from "lucide-react";
import { useCore } from "../context/useCore";

interface TenantSelectorProps {
  onTenantSelected?: () => void;
}

export function TenantSelector({ onTenantSelected }: TenantSelectorProps) {
  const { tenants, currentTenant, setCurrentTenant, setTenants } = useCore();
  const [open, setOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleSelect = (tenant: typeof tenants[0]) => {
    setCurrentTenant(tenant);
    setOpen(false);
    onTenantSelected?.();
  };

  if (!tenants || tenants.length === 0) {
    return (
      <div className="flex items-center justify-center p-8 text-gray-500">
        <div className="text-center">
          <Building2 size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="font-medium">No hay empresas disponibles</p>
          <p className="text-sm mt-1">Contacte al administrador para asignarle una empresa.</p>
        </div>
      </div>
    );
  }

  if (tenants.length === 1) {
    // Auto-select if only one tenant
    if (!currentTenant || currentTenant.id !== tenants[0].id) {
      handleSelect(tenants[0]);
    }
    return null;
  }

  return (
    <div className="flex items-center justify-center p-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <Building2 size={48} className="mx-auto mb-4 text-[#D40000]" />
          <h2 className="text-xl font-bold text-gray-800">Seleccione Empresa</h2>
          <p className="text-sm text-gray-500 mt-1">Elija la empresa con la que desea trabajar</p>
        </div>
        <div className="space-y-2">
          {tenants.map((tenant) => (
            <button
              key={tenant.id}
              onClick={() => handleSelect(tenant)}
              className={`w-full flex items-center gap-3 p-4 rounded-lg border-2 transition-all text-left ${
                currentTenant?.id === tenant.id
                  ? "border-[#D40000] bg-red-50"
                  : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
              }`}
            >
              <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-[#D40000] text-white flex items-center justify-center font-bold text-sm">
                {tenant.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-800 truncate">{tenant.name}</p>
                {tenant.rif && <p className="text-xs text-gray-500">RIF: {tenant.rif}</p>}
                {tenant.tenant_role && (
                  <p className="text-xs text-gray-400 capitalize">{tenant.tenant_role}</p>
                )}
              </div>
              {currentTenant?.id === tenant.id && (
                <Check size={20} className="text-[#D40000] flex-shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
