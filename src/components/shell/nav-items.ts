import {
  ArrowLeftRight,
  CalendarDays,
  CreditCard,
  Coins,
  Wallet,
  Home,
  Landmark,
  Layers,
  Menu,
  HeartPulse,
  Upload,
  Plane,
  Settings,
  Target,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; milestone?: string };

/** `milestone` marca módulos aún no construidos (se muestran deshabilitados, sin datos ficticios). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/inicio", label: "Inicio", icon: Home },
  { href: "/quincena", label: "Mi quincena", icon: Wallet },
  { href: "/movimientos", label: "Movimientos", icon: ArrowLeftRight },
  { href: "/cuentas", label: "Cuentas", icon: Landmark },
  { href: "/tarjetas", label: "Tarjetas", icon: CreditCard },
  { href: "/msi", label: "Meses sin intereses", icon: Layers },
  { href: "/ingresos-esperados", label: "Ingresos esperados", icon: Coins },
  { href: "/metas", label: "Metas", icon: Target },
  { href: "/luna-de-miel", label: "Luna de miel", icon: Plane },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/salud", label: "Salud financiera", icon: HeartPulse },
  { href: "/importar", label: "Importar", icon: Upload },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

/** En móvil: 4 accesos + "Más" (lista completa). */
export const MORE_ITEM: NavItem = { href: "/mas", label: "Más", icon: Menu };
export const MOBILE_NAV = ["/inicio", "/movimientos", "/tarjetas", "/mas"];
