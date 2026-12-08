import {
  ArrowLeftRight,
  CalendarDays,
  CreditCard,
  Home,
  Landmark,
  Layers,
  Menu,
  Plane,
  Settings,
  Target,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; milestone?: string };

/** `milestone` marca módulos aún no construidos (se muestran deshabilitados, sin datos ficticios). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/inicio", label: "Inicio", icon: Home },
  { href: "/movimientos", label: "Movimientos", icon: ArrowLeftRight },
  { href: "/cuentas", label: "Cuentas", icon: Landmark },
  { href: "/tarjetas", label: "Tarjetas", icon: CreditCard },
  { href: "/msi", label: "Meses sin intereses", icon: Layers },
  { href: "/metas", label: "Metas", icon: Target, milestone: "H4" },
  { href: "/luna-de-miel", label: "Luna de miel", icon: Plane, milestone: "H4" },
  { href: "/calendario", label: "Calendario", icon: CalendarDays, milestone: "H4" },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

/** En móvil: 4 accesos + "Más" (lista completa). */
export const MORE_ITEM: NavItem = { href: "/mas", label: "Más", icon: Menu };
export const MOBILE_NAV = ["/inicio", "/movimientos", "/tarjetas", "/mas"];
