import React from "react";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Settings as SettingsIcon,
  ArrowLeftRight,
  History as HistoryIcon,
  BarChart3,
  TrendingUp,
  TrendingDown,
  Landmark,
  Wallet,
  User,
  MessageSquare,
  Award,
  Users,
  Globe,
  PieChart,
  Key,
  UtensilsCrossed,
  CookingPot,
  ScrollText,
  ClipboardList,
  QrCode,
  X,
  LogOut,
  DollarSign,
  Database,
  Clock,
  FileSpreadsheet,
  Link2,
} from "lucide-react";
import { Config } from "../../config";
import { getEnabledModules } from "../modules/ModuleLoader";
import type { ModuleKey } from "../../modules/registry";

type View = string;
type Role = string;

interface NavItemProps {
  icon: React.ElementType;
  label: string;
  view: View;
  activeView: View;
  isOpen: boolean;
  onClick: (view: View) => void;
  allowedRoles: Role[];
  userRole: Role;
  perm?: string;
  userPermissions?: any;
}

const NavItem = (props: NavItemProps) => {
  if (!props.allowedRoles.includes(props.userRole)) return null;
  if (props.perm && props.userPermissions && props.userRole !== "admin") {
    const [mod, action] = props.perm.split(".");
    if (!props.userPermissions[mod]?.[action]) return null;
  }

  const Icon = props.icon;
  const isActive = props.activeView === props.view;

  return (
    <button
      onClick={() => props.onClick(props.view)}
      className={`flex items-center space-x-3 w-full px-4 py-3 rounded-lg transition-all ${
        isActive
          ? "bg-[#009FE3] text-white shadow-sm"
          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      }`}
    >
      <Icon size={20} />
      {props.isOpen && (
        <span className="font-medium text-sm">{props.label}</span>
      )}
    </button>
  );
};

interface CoreSidebarProps {
  activeView: string;
  onSetView: (view: string) => void;
  permissions: any;
  userRole: string;
  isModuleEnabled: (key: string) => boolean;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onLogout: () => void;
  onOpenRateModal: () => void;
  userEmail: string;
  appName: string;
}

export default function CoreSidebar({
  activeView,
  onSetView,
  permissions,
  userRole,
  isSidebarOpen,
  onToggleSidebar,
  onLogout,
  onOpenRateModal,
  userEmail,
  appName,
}: CoreSidebarProps) {
  const enabledModules = getEnabledModules(Config.modules);
  const enabledSet = new Set(enabledModules.map((m) => m.id));
  const isModuleEnabled = (key: ModuleKey) => enabledSet.has(key);

  return (
    <>
      <div className="p-4 md:p-6 flex items-center justify-between border-b border-gray-200 min-w-[256px]">
        <div className="flex items-center gap-3">
          <img src="/ISOTIPOTDP.png" alt={appName} className="h-10 w-auto" />
          <div className="flex flex-col">
            <span className="text-lg font-bold tracking-tighter leading-tight">
              {appName}
            </span>
            <span className="text-[8px] text-gray-500 uppercase tracking-widest font-bold leading-tight">
              Sistema de Gestión
            </span>
          </div>
        </div>
        <button
          onClick={onToggleSidebar}
          className="p-1 hover:bg-gray-100 rounded md:hidden"
        >
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto min-w-[256px]">
        {/* ======================= RESTAURANTE ======================= */}
        <div className="pb-2 mb-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <div className="px-4 py-2 bg-[#009FE3]/10 border-l-2 border-[#009FE3] mb-2">
              <span className="text-[11px] text-[#009FE3] uppercase font-bold tracking-widest">
                RESTAURANTES
              </span>
            </div>
          )}
        </div>

        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={LayoutDashboard}
          label="Dashboard"
          view="dashboard_restaurant"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "supervisor", "cocina", "cajero", "compras"]}
          userRole={userRole}
          perm="dashboard.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={UtensilsCrossed}
          label="Menú"
          view="menu_management"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "supervisor"]}
          userRole={userRole}
          perm="menu.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={ShoppingCart}
          label="POS / Pedidos"
          view="pos"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "cajero", "supervisor"]}
          userRole={userRole}
          perm="pos.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={ClipboardList}
          label="Lista Pedidos"
          view="orders"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "cajero", "cocina", "supervisor"]}
          userRole={userRole}
          perm="orders.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={CookingPot}
          label="Cocina"
          view="kitchen_panel"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "cocina", "supervisor"]}
          userRole={userRole}
          perm="kitchen.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={Package}
          label="Ingredientes"
          view="ingredients"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor", "cocina"]}
          userRole={userRole}
          perm="inventory.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={ScrollText}
          label="Recetas"
          view="recipes"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor"]}
          userRole={userRole}
          perm="recipes.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={Package}
          label="Inventario"
          view="inventory_products"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor"]}
          userRole={userRole}
          perm="inventory.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={Truck}
          label="Proveedores"
          view="suppliers"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor"]}
          userRole={userRole}
          perm="inventory.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={ClipboardList}
          label="Órdenes de Compra"
          view="purchase_orders"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor"]}
          userRole={userRole}
          perm="inventory.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={Truck}
          label="Recepciones"
          view="purchases"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "compras", "supervisor"]}
          userRole={userRole}
          perm="inventory.view"
          userPermissions={permissions}
        />
        )}
        {isModuleEnabled('restaurant') && (
        <NavItem
          icon={Globe}
          label="Menú Público"
          view="public_menu"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "supervisor"]}
          userRole={userRole}
          perm="menu.view"
          userPermissions={permissions}
        />
        )}

        {isModuleEnabled('support') && (
        <NavItem
          icon={MessageSquare}
          label="Soporte"
          view="support"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["admin", "manager", "cashier", "soporte", "cocina", "waiter"]}
          userRole={userRole}
          perm="support.view"
          userPermissions={permissions}
        />
        )}

        {userRole === "admin" && (
          <>
          <div className="pb-2 mb-2">
            <div className="px-4 py-2 bg-[#009FE3]/10 border-l-2 border-[#009FE3] mb-2">
              <span className="text-[11px] text-[#009FE3] uppercase font-bold tracking-widest">
                CONFIGURACIÓN
              </span>
            </div>
          </div>
          {isModuleEnabled('users') && (
          <NavItem
            icon={Users}
            label="Usuarios"
            view="users"
            activeView={activeView}
            isOpen={isSidebarOpen || window.innerWidth < 768}
            onClick={onSetView}
            allowedRoles={["admin"]}
            userRole={userRole}
            perm="users.view"
            userPermissions={permissions}
          />
          )}
          {isModuleEnabled('settings') && (
          <NavItem
            icon={SettingsIcon}
            label="Configuración"
            view="settings"
            activeView={activeView}
            isOpen={isSidebarOpen || window.innerWidth < 768}
            onClick={onSetView}
            allowedRoles={["admin"]}
            userRole={userRole}
            perm="settings.view"
            userPermissions={permissions}
          />
          )}
          {isModuleEnabled('settings') && (
          <NavItem
            icon={Key}
            label="Integraciones / API"
            view="integrations"
            activeView={activeView}
            isOpen={isSidebarOpen || window.innerWidth < 768}
            onClick={onSetView}
            allowedRoles={["admin"]}
            userRole={userRole}
            perm="settings.view"
            userPermissions={permissions}
          />
          )}
          {isModuleEnabled('settings') && (
          <NavItem
            icon={Database}
            label="Importar Datos"
            view="data_import"
            activeView={activeView}
            isOpen={isSidebarOpen || window.innerWidth < 768}
            onClick={onSetView}
            allowedRoles={["director", "admin", "supervisor", "supervisor_compras"]}
            userRole={userRole}
            perm="settings.view"
            userPermissions={permissions}
          />
          )}
          {isModuleEnabled('settings') && (
          <NavItem
            icon={ScrollText}
            label="Declaracion SENIAT"
            view="seniat_declaration"
            activeView={activeView}
            isOpen={isSidebarOpen || window.innerWidth < 768}
            onClick={onSetView}
            allowedRoles={["director", "admin", "supervisor"]}
            userRole={userRole}
            perm="settings.view"
            userPermissions={permissions}
          />
          )}
          </>
        )}

        {userRole !== "admin" && userRole !== "cocina" && (
        <>
        {/* ======================= PROFIT PLUS ======================= */}
        <div className="pb-2 mb-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <div className="px-4 py-2 bg-blue-500/10 border-l-2 border-blue-500 mb-2">
              <span className="text-[11px] text-blue-400 uppercase font-black tracking-widest">
                PROFIT (Sist. Admin)
              </span>
            </div>
          )}
        </div>

        {isModuleEnabled('inventory') && (
        <NavItem
          icon={Package}
          label="Consulta de Stock"
          view="inventory"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "supervisor_compras",
            "vendedor",
            "compras",
            "cajero",
            "supervisor_almacen",
            "almacenista",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('sales') && (
        <NavItem
          icon={ShoppingCart}
          label="Ventas Sistema"
          view="sales"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director"]}
          userRole={userRole}
        />
        )}
        {/* ======================= ERP RG7 ======================= */}
        <div className="pt-6 pb-2 mt-4">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <div className="px-4 py-2 bg-[#D40000]/10 border-l-2 border-[#D40000] mb-2">
              <span className="text-[11px] text-[#D40000] uppercase font-black tracking-widest">
                ERP (Legado)
              </span>
            </div>
          )}
        </div>

        <div className="pb-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Dashboards Centrales
            </span>
          )}
        </div>
        {isModuleEnabled('dashboard') && (
        <NavItem
          icon={LayoutDashboard}
          label="Dashboard"
          view="dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('dashboard') && (
        <NavItem
          icon={Wallet}
          label="Dashboard Admin"
          view="admin_dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('sales') && (
        <NavItem
          icon={TrendingUp}
          label="Dashboard Ventas"
          view="sales_dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director"]}
          userRole={userRole}
        />
        )}

        <div className="pt-4 pb-2 mt-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Ventas y Cobranza
            </span>
          )}
        </div>
        {isModuleEnabled('sales') && (
        <NavItem
          icon={TrendingUp}
          label="Ingresos"
          view="income"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
            "cajero",
            "vendedor",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('sales') && (
        <NavItem
          icon={HistoryIcon}
          label="Cashea"
          view="cashea"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('sales') && (
        <NavItem
          icon={Wallet}
          label="CxC / Créditos"
          view="cxc"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('crm') && (
        <NavItem
          icon={User}
          label="Agenda / Clientes"
          view="customers"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('crm') && (
        <NavItem
          icon={MessageSquare}
          label="CRM WhatsApp"
          view="crm"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
            "vendedor",
          ]}
          userRole={userRole}
        />
        )}

        <div className="pt-4 pb-2 mt-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Tesorería y Egresos
            </span>
          )}
        </div>
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={PieChart}
          label="Dashboard Egresos"
          view="expenses_dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={TrendingDown}
          label="Control de Gastos"
          view="expenses"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={TrendingDown}
          label="CxP (Deudas)"
          view="cxp"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={Landmark}
          label="Bancos"
          view="banks"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={HistoryIcon}
          label="Historial Bancos"
          view="bank_history"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={FileSpreadsheet}
          label="Extracto Bancario"
          view="bank_statement_import"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={Link2}
          label="Conciliación"
          view="conciliation"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={ArrowLeftRight}
          label="Transf. Internas"
          view="internal_transfers"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={HistoryIcon}
          label="Cuadre de Caja"
          view="cashier_closing"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
            "cajero",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('accounting') && (
        <NavItem
          icon={Wallet}
          label="Comisiones"
          view="commissions"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "administrador"]}
          userRole={userRole}
        />
        )}

        <div className="pt-4 pb-2 mt-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Logística y Compras
            </span>
          )}
        </div>
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={ArrowLeftRight}
          label="Compras / Recepciones"
          view="purchases"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_compras",
            "compras",
            "administrador",
            "supervisor_almacen",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={HistoryIcon}
          label="Ordenes de Compra"
          view="purchase_orders"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_compras",
            "compras",
            "administrador",
            "supervisor_almacen",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={Truck}
          label="Proveedores"
          view="suppliers"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_compras",
            "compras",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('purchases') && (
        <NavItem
          icon={BarChart3}
          label="Inteligencia FORDMAC"
          view="fordmac"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor_compras", "compras"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('logistics') && (
        <NavItem
          icon={Globe}
          label="Logística Global"
          view="director_logistics"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('logistics') && (
        <NavItem
          icon={Truck}
          label="Seguimiento Delivery"
          view="delivery_dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('logistics') && (
        <NavItem
          icon={Truck}
          label="Panel Motorizados"
          view="delivery_panel"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
            "cajero",
            "vendedor",
            "soporte",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('logistics') && (
        <NavItem
          icon={Package}
          label="Envíos Nacionales"
          view="national_shipping"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('sales') && (
        <NavItem
          icon={Award}
          label="Rendimiento Canales"
          view="seller_performance"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "supervisor_ventas",
            "administrador",
          ]}
          userRole={userRole}
        />
        )}

        <div className="pt-4 pb-2 mt-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Almacén e Inventario
            </span>
          )}
        </div>
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={Package}
          label="Consulta de Stock (ERP)"
          view="erp_inventory"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "administrador",
            "supervisor_almacen",
            "almacenista",
            "vendedor",
            "compras",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={BarChart3}
          label="Dashboard Inventario"
          view="inventory_dashboard"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={Database}
          label="Gestión de Almacén"
          view="warehouse"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "administrador",
            "supervisor_almacen",
            "almacenista",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('inventory') && (
        <NavItem
          icon={ArrowLeftRight}
          label="Inter-empresas"
          view="intercompany"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "supervisor", "compras", "supervisor_almacen"]}
          userRole={userRole}
        />
        )}

        <div className="pt-4 pb-2 mt-2">
          {(isSidebarOpen || window.innerWidth < 768) && (
            <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
              Operaciones y Soporte
            </span>
          )}
        </div>
        {isModuleEnabled('support') && (
        <NavItem
          icon={MessageSquare}
          label="Soporte Técnico"
          view="support"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={[
            "director",
            "supervisor",
            "cajero",
            "vendedor",
            "compras",
          ]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('payroll') && (
        <NavItem
          icon={Users}
          label="Control Asistencia"
          view="attendance_admin"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "administrador"]}
          userRole={userRole}
        />
        )}
        {isModuleEnabled('payroll') && (
        <NavItem
          icon={QrCode}
          label="Mostrar QR"
          view="attendance_qr"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "administrador", "cajero"]}
          userRole={userRole}
        />
        )}

        {(userRole === "director" || userRole === "supervisor") && (
          <>
            <div className="pt-4 pb-2 mt-2">
              {(isSidebarOpen || window.innerWidth < 768) && (
                <span className="px-4 text-[10px] text-gray-500 uppercase font-black tracking-widest">
                  Configuración
                </span>
              )}
            </div>
            <NavItem
              icon={HistoryIcon}
              label="Cola de Eventos"
              view="sync"
              activeView={activeView}
              isOpen={isSidebarOpen || window.innerWidth < 768}
              onClick={onSetView}
              allowedRoles={["director", "supervisor"]}
              userRole={userRole}
            />
            {isModuleEnabled('settings') && (
            <NavItem
              icon={SettingsIcon}
              label="Usuarios / Roles"
              view="settings"
              activeView={activeView}
              isOpen={isSidebarOpen || window.innerWidth < 768}
              onClick={onSetView}
              allowedRoles={["director", "supervisor"]}
              userRole={userRole}
            />
            )}
          </>
        )}
        {isModuleEnabled('settings') && (
        <NavItem
          icon={Key}
          label="Integraciones / API"
          view="integrations"
          activeView={activeView}
          isOpen={isSidebarOpen || window.innerWidth < 768}
          onClick={onSetView}
          allowedRoles={["director", "administrador"]}
          userRole={userRole}
        />
        )}
        </>
        )}
      </nav>

      <div className="p-4 border-t border-gray-800 bg-[#121212] min-w-[256px]">
        <div className="flex items-center justify-between group">
          <div className="flex items-center space-x-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shadow-inner uppercase tracking-wider
              ${userRole === "director" ? "bg-[#D40000] text-white" : userRole === "supervisor" ? "bg-blue-600 text-white" : userRole === "administrador" ? "bg-purple-600 text-white" : userRole === "vendedor" ? "bg-indigo-600 text-white" : userRole === "supervisor_almacen" ? "bg-amber-600 text-white" : userRole === "almacenista" ? "bg-teal-600 text-white" : "bg-emerald-600 text-white"}`}
            >
              {userRole.substring(0, 2)}
            </div>
            {(isSidebarOpen || window.innerWidth < 768) && (
              <div className="flex flex-col">
                <span className="text-xs font-bold truncate w-24 text-gray-200">
                  {userEmail}
                </span>
                <span className="text-[9px] text-gray-500 font-mono uppercase tracking-widest">
                  {userRole}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center">
            {(isSidebarOpen || window.innerWidth < 768) &&
              userRole === "director" && (
                <button
                  onClick={onOpenRateModal}
                  className="p-2 text-gray-500 hover:text-green-400 hover:bg-green-900/20 rounded-lg transition-all mr-1"
                  title="Establecer Tasa del Día"
                >
                  <DollarSign size={16} />
                </button>
              )}
            {(isSidebarOpen || window.innerWidth < 768) && (
              <button
                onClick={onLogout}
                className="p-2 text-gray-500 hover:text-white hover:bg-white/5 rounded-lg transition-all"
                title="Cerrar Sesión"
              >
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
