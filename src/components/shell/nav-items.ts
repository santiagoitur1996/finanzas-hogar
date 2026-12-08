import {
  ArrowLeftRight,
  CalendarDays,
  CreditCard,
  Home,
  Landmark,
  Layers,
  Plane,
  Settings,
  Target,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; milestone?: string };

/** `milestone` marca módulos aún no construidos (se muestran deshabilitados, sin datos ficticios). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/inicio", label: "Inicio", icon: Home },
  { href: "/movimientos", label: "Movimientos", icon: ArrowLeftRight, milestone: "H2" },
  { href: "/cuentas", label: "Cuentas", icon: Landmark, milestone: "H2" },
  { href: "/tarjetas", label: "Tarjetas", icon: CreditCard, milestone: "H3" },
  { href: "/msi", label: "Meses sin intereses", icon: Layers, milestone: "H3" },
  { href: "/metas", label: "Metas", icon: Target, milestone: "H4" },
  { href: "/luna-de-miel", label: "Luna de miel", icon: Plane, milestone: "H4" },
  { href: "/calendario", label: "Calendario", icon: CalendarDays, milestone: "H4" },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

export const MOBILE_NAV = ["/inicio", "/movimientos", "/metas", "/ajustes"];
