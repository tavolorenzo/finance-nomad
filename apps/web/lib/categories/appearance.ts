import {
  Tag,
  ShoppingCart,
  Home,
  Plane,
  Utensils,
  Ticket,
  HeartPulse,
  Laptop,
  Receipt,
  Car,
  Coffee,
  Dumbbell,
  Book,
  type LucideIcon
} from 'lucide-react'

export const UNCATEGORIZED_CATEGORY_ID = 'uncategorized'

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  tag: Tag,
  'shopping-cart': ShoppingCart,
  home: Home,
  plane: Plane,
  utensils: Utensils,
  coffee: Coffee,
  ticket: Ticket,
  'heart-pulse': HeartPulse,
  laptop: Laptop,
  receipt: Receipt,
  car: Car,
  dumbbell: Dumbbell,
  book: Book
}

export function getCategoryIcon(icon?: string | null): LucideIcon {
  return CATEGORY_ICON_MAP[icon ?? 'tag'] || Tag
}

export function getCategoryColorClasses(color?: string | null): string {
  switch (color) {
    case 'income':
      return 'bg-income/15 text-income border-income/30'
    case 'expense':
      return 'bg-expense/15 text-expense border-expense/30'
    case 'pending':
      return 'bg-pending/15 text-pending border-pending/30'
    case 'accent':
    default:
      return 'bg-accent/15 text-accent border-accent/30'
  }
}
