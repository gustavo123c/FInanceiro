import {
  Car,
  CircleEllipsis,
  CreditCard,
  Fuel,
  GraduationCap,
  HeartPulse,
  Home,
  PartyPopper,
  Repeat,
  ShoppingBag,
  Users,
  Utensils,
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  ArrowLeftRight,
  Plane,
  Gift,
  Baby,
  Dog,
  Dumbbell,
  BookOpen,
  Briefcase,
  Smartphone,
  Shirt,
  Coffee,
  Bus,
  Wifi,
  ShoppingCart,
  Gamepad2,
  Landmark,
  Smile,
  type LucideIcon,
} from "lucide-react";
import type { TipoMovimento } from "@/lib/financas/tipos";

const ICONES: Record<string, LucideIcon> = {
  utensils: Utensils,
  "shopping-cart": ShoppingCart,
  coffee: Coffee,
  car: Car,
  bus: Bus,
  fuel: Fuel,
  "party-popper": PartyPopper,
  "gamepad-2": Gamepad2,
  repeat: Repeat,
  home: Home,
  wifi: Wifi,
  "heart-pulse": HeartPulse,
  dumbbell: Dumbbell,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  "shopping-bag": ShoppingBag,
  shirt: Shirt,
  smartphone: Smartphone,
  "credit-card": CreditCard,
  users: Users,
  baby: Baby,
  dog: Dog,
  gift: Gift,
  smile: Smile,
  landmark: Landmark,
  plane: Plane,
  briefcase: Briefcase,
  "circle-ellipsis": CircleEllipsis,
};

export const ICONES_DISPONIVEIS = Object.keys(ICONES);

/** Paleta das categorias (mesma do banco; ordem validada para daltonismo nos 8 primeiros tons). */
export const CORES_CATEGORIA = [
  "#338ced",
  "#e76624",
  "#12a5bd",
  "#d28e05",
  "#d6409f",
  "#0aac23",
  "#9887ef",
  "#eb6263",
  "#5b9cf0",
  "#b39cf5",
  "#8b93a1",
  "#6b717c",
];

const POR_TIPO: Record<TipoMovimento, LucideIcon> = {
  entrada: ArrowDownLeft,
  saida: ArrowUpRight,
  investimento: PiggyBank,
  transferencia: ArrowLeftRight,
};

export function IconeCategoria({ nome, tipo, className }: { nome?: string | null; tipo: TipoMovimento; className?: string }) {
  const Comp = (tipo === "saida" && nome && ICONES[nome]) || POR_TIPO[tipo];
  return <Comp className={className} aria-hidden />;
}
