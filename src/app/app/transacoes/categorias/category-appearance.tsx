import {
  Car,
  Clapperboard,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  Music2,
  PawPrint,
  Plane,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  Wallet,
  Wrench,
} from "lucide-react";
import styles from "./category-appearance.module.css";

const icons = {
  tag: Tag,
  food: Utensils,
  cart: ShoppingBasket,
  car: Car,
  fuel: Fuel,
  home: House,
  heart: HeartPulse,
  school: GraduationCap,
  bag: ShoppingBag,
  music: Music2,
  play: Clapperboard,
  plane: Plane,
  wallet: Wallet,
  landmark: Landmark,
  paw: PawPrint,
  tools: Wrench,
  gift: Gift,
};

export function CategoryIcon({
  icon = "tag",
  color = "slate",
}: {
  icon?: string;
  color?: string;
}) {
  const Icon = Object.hasOwn(icons, icon)
    ? icons[icon as keyof typeof icons]
    : Tag;
  return (
    <span
      aria-hidden="true"
      data-color={color}
      className={`grid size-9 shrink-0 place-items-center rounded-xl ${styles.categoryIcon}`}
    >
      <Icon size={17} strokeWidth={1.9} />
    </span>
  );
}
