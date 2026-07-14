import React, { createContext, useState, useCallback, useMemo } from "react";

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  rif?: string;
  tenant_role?: string;
  is_active?: boolean;
  created_at?: string;
}

export interface CoreContextValue {
  user: any;
  userRole: string | null;
  permissions: any;
  loading: boolean;
  activeBranch: string | null;
  activeCompany: string | null;
  tenants: Tenant[];
  currentTenant: Tenant | null;
  logout: () => void;
  setUser: (user: any) => void;
  setUserRole: (role: string | null) => void;
  setPermissions: (permissions: any) => void;
  setLoading: (loading: boolean) => void;
  setActiveBranch: (branch: string | null) => void;
  setActiveCompany: (company: string | null) => void;
  setTenants: (tenants: Tenant[]) => void;
  setCurrentTenant: (tenant: Tenant | null) => void;
}

const defaultContext: CoreContextValue = {
  user: null,
  userRole: null,
  permissions: null,
  loading: true,
  activeBranch: null,
  activeCompany: null,
  tenants: [],
  currentTenant: null,
  logout: () => {},
  setUser: () => {},
  setUserRole: () => {},
  setPermissions: () => {},
  setLoading: () => {},
  setActiveBranch: () => {},
  setActiveCompany: () => {},
  setTenants: () => {},
  setCurrentTenant: () => {},
};

export const CoreContext = createContext<CoreContextValue>(defaultContext);

const TENANT_KEY = 'tdp_core_tenant_id';

export function CoreProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeBranch, setActiveBranch] = useState<string | null>(null);
  const [activeCompany, setActiveCompany] = useState<string | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [currentTenant, setCurrentTenantState] = useState<Tenant | null>(() => {
    const stored = localStorage.getItem(TENANT_KEY);
    return stored ? JSON.parse(stored) : null;
  });

  const setCurrentTenant = useCallback((tenant: Tenant | null) => {
    setCurrentTenantState(tenant);
    if (tenant) {
      localStorage.setItem(TENANT_KEY, JSON.stringify(tenant));
      localStorage.setItem('tdp_core_tenant_id', tenant.id);
    } else {
      localStorage.removeItem(TENANT_KEY);
      localStorage.removeItem('tdp_core_tenant_id');
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setUserRole(null);
    setPermissions(null);
    setTenants([]);
    setCurrentTenant(null);
  }, [setCurrentTenant]);

  const value = useMemo(() => ({
    user,
    userRole,
    permissions,
    loading,
    activeBranch,
    activeCompany,
    tenants,
    currentTenant,
    logout,
    setUser,
    setUserRole,
    setPermissions,
    setLoading,
    setActiveBranch,
    setActiveCompany,
    setTenants,
    setCurrentTenant,
  }), [user, userRole, permissions, loading, activeBranch, activeCompany, tenants, currentTenant, logout, setCurrentTenant]);

  return (
    <CoreContext.Provider value={value}>
      {children}
    </CoreContext.Provider>
  );
}
