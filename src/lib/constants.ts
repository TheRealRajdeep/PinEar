import {
  Home01Icon,
  SearchIcon,
  PlusSignCircleIcon,
  Notification02Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

export type NavItem = {
  label: string;
  href: string;
  icon: IconSvgElement;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Feed", href: "/feed", icon: Home01Icon },
  { label: "Search", href: "/search", icon: SearchIcon },
  { label: "Create", href: "/create", icon: PlusSignCircleIcon },
  { label: "Notifications", href: "/notifications", icon: Notification02Icon },
  { label: "Profile", href: "/profile", icon: UserCircleIcon },
];
