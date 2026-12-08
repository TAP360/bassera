/** Category codes the transactions API accepts. Expenses are sent with a negative amount, income positive. */
export type ExpenseCategoryCode =
  | "FOOD_DRINK" | "SHOPPING" | "TRANSPORT" | "HOUSING" | "HEALTH" | "FUN"
  | "EDUCATION" | "BILLS" | "SAVINGS" | "TRAVEL" | "FAMILY" | "OTHER_EXPENSES";
export type IncomeCategoryCode = "SALARY" | "FREELANCE" | "INVESTMENT" | "GIFT" | "RENTAL" | "OTHER_INCOME";
export type CategoryCode = ExpenseCategoryCode | IncomeCategoryCode;

export interface Category {
  id: string;
  /** Value sent to and returned by the transactions API. */
  code: CategoryCode;
  label: string;
  icon: string;
  color: string;
  emoji: string;
}

export const EXPENSE_CATEGORIES: Category[] = [
  { id: "food", code: "FOOD_DRINK", label: "Food & Drink", icon: "coffee", color: "#F37021", emoji: "🍔" },
  { id: "shopping", code: "SHOPPING", label: "Shopping", icon: "shopping-bag", color: "#92278F", emoji: "🛍️" },
  { id: "transport", code: "TRANSPORT", label: "Transport", icon: "map-pin", color: "#2E3192", emoji: "🚗" },
  { id: "housing", code: "HOUSING", label: "Housing", icon: "home", color: "#0EA5E9", emoji: "🏠" },
  { id: "health", code: "HEALTH", label: "Health", icon: "heart", color: "#EF4444", emoji: "💊" },
  { id: "entertainment", code: "FUN", label: "Fun", icon: "film", color: "#F59E0B", emoji: "🎬" },
  { id: "education", code: "EDUCATION", label: "Education", icon: "book-open", color: "#3B82F6", emoji: "📚" },
  { id: "bills", code: "BILLS", label: "Bills", icon: "zap", color: "#64748B", emoji: "⚡" },
  { id: "savings", code: "SAVINGS", label: "Savings", icon: "trending-up", color: "#22C55E", emoji: "💰" },
  { id: "travel", code: "TRAVEL", label: "Travel", icon: "map", color: "#8B5CF6", emoji: "✈️" },
  { id: "family", code: "FAMILY", label: "Family", icon: "users", color: "#EC4899", emoji: "👨‍👩‍👧" },
  { id: "other", code: "OTHER_EXPENSES", label: "Other expenses", icon: "more-horizontal", color: "#94A3B8", emoji: "📌" },
];

export const INCOME_CATEGORIES: Category[] = [
  { id: "salary", code: "SALARY", label: "Salary", icon: "briefcase", color: "#22C55E", emoji: "💼" },
  { id: "freelance", code: "FREELANCE", label: "Freelance", icon: "code", color: "#2E3192", emoji: "💻" },
  { id: "investment", code: "INVESTMENT", label: "Investment", icon: "trending-up", color: "#F59E0B", emoji: "📈" },
  { id: "gift", code: "GIFT", label: "Gift", icon: "gift", color: "#EC4899", emoji: "🎁" },
  { id: "rental", code: "RENTAL", label: "Rental", icon: "home", color: "#0EA5E9", emoji: "🏘️" },
  { id: "other_in", code: "OTHER_INCOME", label: "Other Income", icon: "dollar-sign", color: "#94A3B8", emoji: "💵" },
];

export const EMOTION_TAGS = [
  { id: "planned", label: "Planned", emoji: "✅", color: "#22C55E" },
  { id: "impulse", label: "Impulse", emoji: "⚡", color: "#F37021" },
  { id: "routine", label: "Routine", emoji: "🔄", color: "#2E3192" },
  { id: "stressed", label: "Stressed", emoji: "😰", color: "#EF4444" },
  { id: "rewarded", label: "Reward", emoji: "🎉", color: "#F59E0B" },
  { id: "regret", label: "Regret", emoji: "😬", color: "#92278F" },
];

/** Finds a category by its local id ("food") or its API code ("FOOD_DRINK", any case). */
export function getCategoryById(id: string): Category | undefined {
  const code = id.toUpperCase();
  return [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].find((c) => c.id === id || c.code === code);
}

/**
 * Category ids the AI extraction endpoints return that do not match a local id.
 * Anything not listed falls through to an id, code or label match.
 */
const EXTRACTED_CATEGORY_ALIASES: Record<string, string> = {
  grocery: "food",
  groceries: "food",
  food: "food",
  food_drink: "food",
  // The scan endpoint returns this one.
  food_dining: "food",
  food_and_dining: "food",
  dining: "food",
  dining_out: "food",
  restaurant: "food",
  restaurants: "food",
  transportation: "transport",
  transport: "transport",
  fuel: "transport",
  healthcare: "health",
  medical: "health",
  pharmacy: "health",
  entertainment: "entertainment",
  utilities: "bills",
  rent: "housing",
  groceries_and_food: "food",
};

/**
 * Maps a category returned by the receipt/voice extraction API ("groceries",
 * "FOOD_DRINK", "Food & Drink") onto a local expense category, falling back to
 * "Other expenses" when nothing matches.
 */
export function getExtractedCategory(value: string): Category {
  const normalized = value.trim().toLowerCase().replace(/[\s&-]+/g, "_");
  const categoryId = EXTRACTED_CATEGORY_ALIASES[normalized] ?? normalized;
  const matched = EXPENSE_CATEGORIES.find(
    (category) =>
      category.id === categoryId ||
      category.code.toLowerCase() === normalized ||
      category.label.toLowerCase().replace(/[\s&-]+/g, "_") === normalized,
  );
  const fallback = EXPENSE_CATEGORIES.find((category) => category.id === "other");
  if (matched) return matched;
  if (fallback) return fallback;
  throw new Error("EXTRACTED_CATEGORY_FALLBACK_MISSING");
}
