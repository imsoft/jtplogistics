"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  HandCoins,
  ReceiptText,
  Landmark,
  Wallet,
  FileBarChart,
  Handshake,
  User as UserIcon,
  Lightbulb,
  MessageSquare,
  Route as RouteIcon,
  ScrollText,
  Boxes,
  Calculator,
  Users,
  UserRound,
  ShoppingBag,
  Truck,
  Search,
  ClipboardCheck,
  FileText,
  Laptop,
  Smartphone,
  Mail,
  MailCheck,
  ClipboardList,
  Network,
  Building2,
  DollarSign,
  LayoutPanelTop,
  LifeBuoy,
  Wrench,
  Clock,
  CalendarClock,
  Star,
} from "lucide-react";
import { DashboardSidebar, type NavItem, type NavGroup } from "@/components/dashboard/dashboard-sidebar";

interface Permissions {
  canViewMessages: boolean;
  canViewIdeas: boolean;
  canViewRoutes: boolean;
  canViewRouteLogs: boolean;
  canViewUnitTypes: boolean;
  canViewQuotes: boolean;
  canViewProviders: boolean;
  canViewProviderProspects: boolean;
  canViewProviderOnboardings: boolean;
  canViewClientLeads: boolean;
  canViewBilling: boolean;
  canViewQuoteKpis: boolean;
  canViewClients: boolean;
  canViewEmployees: boolean;
  canUpdateEmployees: boolean;
  canViewVendors: boolean;
  canViewLaptops: boolean;
  canViewMaintenance: boolean;
  canViewEmailDemos: boolean;
  canViewPhones: boolean;
  canViewEmails: boolean;
  canViewTasks: boolean;
  canViewShipments: boolean;
  canViewFinances: boolean;
  canViewMaritimeQuotes: boolean;
  canViewMural: boolean;
  canViewTimeClock: boolean;
  canManageSchedules: boolean;
}

const BASE = "/collaborator/dashboard";

interface PermNavItem extends Omit<NavItem, "subItems"> {
  permission?: keyof Permissions;
  subItems?: { title: string; href: string; permission: keyof Permissions }[];
}

interface PermNavGroup {
  label: string;
  items: PermNavItem[];
}

const allNavGroups: PermNavGroup[] = [
  {
    label: "Operaciones",
    items: [
      { title: "Rutas", href: `${BASE}/routes`, icon: RouteIcon, permission: "canViewRoutes" },
      {
        title: "Cotizador",
        href: "cotizador",
        icon: Calculator,
        subItems: [
          { title: "Cotizador nacional", href: `${BASE}/quotes`, permission: "canViewQuotes" },
          { title: "Cotizador marítimo", href: `${BASE}/maritime-quotes`, permission: "canViewMaritimeQuotes" },
          // Por ahora usa los mismos permisos que el nacional.
          { title: "Cotizador internacional", href: `${BASE}/international-quotes`, permission: "canViewQuotes" },
        ],
      },
      { title: "KPIs de cotizaciones", href: `${BASE}/quote-kpis`, icon: BarChart3, permission: "canViewQuoteKpis" },
      { title: "Tipos de unidades", href: `${BASE}/unit-types`, icon: Boxes, permission: "canViewUnitTypes" },
      { title: "Mensajes", href: `${BASE}/messages`, icon: MessageSquare, permission: "canViewMessages" },
      
    ],
  },
  {
    label: "Finanzas",
    items: [
      { title: "Embarques", href: `${BASE}/shipments`, icon: Truck, permission: "canViewShipments" },
      { title: "Finanzas", href: `${BASE}/finances`, icon: DollarSign, permission: "canViewFinances" },
      { title: "Cuentas por cobrar", href: `${BASE}/billing/receivables`, icon: HandCoins, permission: "canViewBilling" },
      { title: "Cuentas por pagar", href: `${BASE}/billing/payables`, icon: ReceiptText, permission: "canViewBilling" },
      { title: "Bancos", href: `${BASE}/billing/banks`, icon: Landmark, permission: "canViewBilling" },
      { title: "Gastos", href: `${BASE}/billing/expenses`, icon: Wallet, permission: "canViewBilling" },
      { title: "Reportes de administración", href: `${BASE}/billing/reports`, icon: FileBarChart, permission: "canViewBilling" },
    ],
  },
  {
    label: "Contactos",
    items: [
      { title: "Clientes", href: `${BASE}/clients`, icon: Users, permission: "canViewClients" },
      { title: "Prospección de clientes", href: `${BASE}/client-leads`, icon: Handshake, permission: "canViewClientLeads" },
      { title: "Proveedores", href: `${BASE}/providers`, icon: Building2, permission: "canViewProviders" },
      // Todos evalúan: cada persona califica a los proveedores del mes.
      { title: "Evaluación de transportistas", href: `${BASE}/provider-evaluations`, icon: Star },
      { title: "Prospección de proveedores", href: `${BASE}/prospects`, icon: Search, permission: "canViewProviderProspects" },
      { title: "Alta de proveedores", href: `${BASE}/provider-onboardings`, icon: ClipboardCheck, permission: "canViewProviderOnboardings" },
    ],
  },
  {
    label: "Equipo",
    items: [
      { title: "Mural", href: `${BASE}/mural`, icon: LayoutPanelTop, permission: "canViewMural" },
      { title: "Vendedores", href: `${BASE}/vendors`, icon: ShoppingBag, permission: "canViewVendors" },
      { title: "Colaboradores", href: `${BASE}/employees`, icon: UserRound, permission: "canViewEmployees" },
      { title: "Organigrama", href: `${BASE}/employees/org-chart`, icon: Network, permission: "canViewEmployees" },
      { title: "Acta administrativa", href: `${BASE}/employees/acta`, icon: FileText, permission: "canUpdateEmployees" },
    ],
  },
  {
    label: "Activos",
    items: [
      { title: "Laptops", href: `${BASE}/laptops`, icon: Laptop, permission: "canViewLaptops" },
      { title: "Celulares", href: `${BASE}/phones`, icon: Smartphone, permission: "canViewPhones" },
      { title: "Correos", href: `${BASE}/emails`, icon: Mail, permission: "canViewEmails" },
    ],
  },
  {
    label: "Otros",
    items: [
      { title: "Ideas", href: `${BASE}/ideas`, icon: Lightbulb, permission: "canViewIdeas" },
      { title: "Correos de prueba", href: `${BASE}/email-demos`, icon: MailCheck, permission: "canViewEmailDemos" },
      { title: "Tareas", href: `${BASE}/tasks`, icon: ClipboardList, permission: "canViewTasks" },
      { title: "Historial de cambios", href: `${BASE}/route-logs`, icon: ScrollText, permission: "canViewRouteLogs" },
    ],
  },
  {
    label: "Mi cuenta",
    items: [
      { title: "Checador", href: `${BASE}/time-clock`, icon: Clock },
      { title: "Registro del checador", href: `${BASE}/time-clock-log`, icon: CalendarClock, permission: "canViewTimeClock" },
      { title: "Mantenimientos", href: `${BASE}/maintenance`, icon: Wrench, permission: "canViewMaintenance" },
      { title: "Soporte de TI", href: `${BASE}/support`, icon: LifeBuoy },
      { title: "Perfil", href: `${BASE}/profile`, icon: UserIcon },
    ],
  },
];

export function CollaboratorAppSidebar() {
  const [permissions, setPermissions] = useState<Permissions | null>(null);

  useEffect(() => {
    fetch("/api/collaborator/permissions")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Permissions | null) => {
        if (data) setPermissions(data);
      })
      .catch(() => {});
  }, []);

  const navGroups: NavGroup[] = allNavGroups
    .map((group) => ({
      label: group.label,
      items: group.items
        .map((item): NavItem => ({
          ...item,
          // Del submenú solo quedan los cotizadores que puede ver.
          subItems: item.subItems?.filter((s) => permissions?.[s.permission]),
        }))
        .filter((item, i) => {
          const def = group.items[i];
          if (def.subItems) return (item.subItems?.length ?? 0) > 0;
          if (!def.permission) return true;
          if (!permissions) return false; // hide until loaded
          return permissions[def.permission];
        }),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <DashboardSidebar
      navGroups={navGroups}
      label="Mi panel"
      homeHref={BASE}
      homeLabel="Inicio"
      profileHref={`${BASE}/profile`}
    />
  );
}
