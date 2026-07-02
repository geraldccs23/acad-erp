import React, { createContext, useState, useCallback, useMemo } from "react";

export interface CoreContextValue {
  user: any;
  userRole: string | null;
  permissions: any;
  loading: boolean;
  activeBranch: string | null;
  activeCompany: string | null;
  logout: () => void;
  setUser: (user: any) => void;
  setUserRole: (role: string | null) => void;
  setPermissions: (permissions: any) => void;
  setLoading: (loading: boolean) => void;
  setActiveBranch: (branch: string | null) => void;
  setActiveCompany: (company: string | null) => void;
}

const defaultContext: CoreContextValue = {
  user: null,
  userRole: null,
  permissions: null,
  loading: true,
  activeBranch: null,
  activeCompany: null,
  logout: () => {},
  setUser: () => {},
  setUserRole: () => {},
  setPermissions: () => {},
  setLoading: () => {},
  setActiveBranch: () => {},
  setActiveCompany: () => {},
};

export const CoreContext = createContext<CoreContextValue>(defaultContext);

export function CoreProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeBranch, setActiveBranch] = useState<string | null>(null);
  const [activeCompany, setActiveCompany] = useState<string | null>(null);

  const logout = useCallback(() => {
    setUser(null);
    setUserRole(null);
    setPermissions(null);
  }, []);

  const value = useMemo(() => ({
    user,
    userRole,
    permissions,
    loading,
    activeBranch,
    activeCompany,
    logout,
    setUser,
    setUserRole,
    setPermissions,
    setLoading,
    setActiveBranch,
    setActiveCompany,
  }), [user, userRole, permissions, loading, activeBranch, activeCompany, logout]);

  return (
    <CoreContext.Provider value={value}>
      {children}
    </CoreContext.Provider>
  );
}
