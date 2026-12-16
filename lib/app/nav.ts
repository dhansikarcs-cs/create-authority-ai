import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bell,
  Bot,
  BrainCircuit,
  CircleDollarSign,
  Cpu,
  Database,
  FileCheck2,
  FlaskConical,
  Gauge,
  GitBranch,
  LayoutDashboard,
  Plug,
  RefreshCw,
  ScrollText,
  ScanSearch,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  Wrench,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Single source of truth for the persistent sidebar. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Overview", href: "/overview", icon: LayoutDashboard }],
  },
  {
    label: "Agent intelligence",
    items: [
      { label: "Agent fleet", href: "/agents", icon: Bot },
      { label: "Live monitor", href: "/activity", icon: Activity },
      { label: "Delegation graph", href: "/delegation", icon: GitBranch },
    ],
  },
  {
    label: "Human authority",
    items: [
      { label: "Authority", href: "/authority", icon: ShieldCheck },
      { label: "Policies & boundaries", href: "/policies", icon: SlidersHorizontal },
      { label: "Manual check", href: "/verify", icon: ScanSearch },
      { label: "Policy playground", href: "/playground", icon: FlaskConical },
      { label: "Lifecycle", href: "/lifecycle", icon: RefreshCw },
      { label: "Evidence", href: "/evidence", icon: FileCheck2 },
    ],
  },
  {
    label: "Resource intelligence",
    items: [
      { label: "Resources", href: "/resources", icon: Gauge },
      { label: "Compute", href: "/resources/compute", icon: Cpu },
      { label: "Financial", href: "/resources/financial", icon: CircleDollarSign },
      { label: "Tokens & models", href: "/resources/tokens", icon: BrainCircuit },
      { label: "Tools & APIs", href: "/resources/tools", icon: Wrench },
      { label: "Data access", href: "/resources/data", icon: Database },
      { label: "Budgets & limits", href: "/budgets", icon: Wallet },
    ],
  },
  {
    label: "Governance",
    items: [
      { label: "Security events", href: "/security", icon: ShieldAlert },
      { label: "Alerts", href: "/alerts", icon: Bell },
      { label: "Audit & evidence", href: "/audit", icon: ScrollText },
    ],
  },
  {
    label: "Configuration",
    items: [
      { label: "Connect agent", href: "/integrations", icon: Plug },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

export function isNavActive(href: string, pathname: string): boolean {
  if (href === "/overview") return pathname === "/overview" || pathname === "/dashboard";
  if (href === "/resources") return pathname === "/resources";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function currentNavItem(pathname: string): NavItem | null {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isNavActive(item.href, pathname)) return item;
    }
  }
  return null;
}
