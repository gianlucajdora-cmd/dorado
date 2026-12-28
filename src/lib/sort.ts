import type { MediaItem, SortOrder } from "@/types/media";

export const SORT_ORDERS: { value: SortOrder; label: string }[] = [
  { value: "popular", label: "Most popular" },
  { value: "rating", label: "Highest rated" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A to Z" },
];

export const WATCHLIST_SORTS = [
  { value: "added", label: "Recently added" },
  ...SORT_ORDERS.filter((order) => order.value !== "popular"),
] as const;

export const RATED_SORTS = [
  { value: "rated", label: "Recently rated" },
  { value: "stars", label: "Your rating" },
  ...SORT_ORDERS.filter((order) => order.value !== "popular"),
] as const;

export function isSortOrder(value: unknown): value is SortOrder {
  return SORT_ORDERS.some((order) => order.value === value);
}

const number = (value: string | undefined) => Number.parseFloat(value ?? "") || undefined;

/** Titles with nothing to sort by go last, whichever way the order runs. */
function compare(a: number | undefined, b: number | undefined, direction: 1 | -1): number {
  if (a === undefined || b === undefined) return Number(a === undefined) - Number(b === undefined);
  return (a - b) * direction;
}

/** Puts "The Wire" under W. */
const titleKey = (title: string) => title.replace(/^(?:the|an?)\s+/i, "");

export function byTitle(a: MediaItem, b: MediaItem): number {
  return titleKey(a.title).localeCompare(titleKey(b.title), "en-GB", { numeric: true });
}

/** "popular" keeps the order given, since only the source knows how popular a title is. */
export function sortItems<T extends MediaItem>(items: T[], sort: SortOrder): T[] {
  const sorted = [...items];
  switch (sort) {
    case "rating":
      return sorted.sort((a, b) => compare(number(a.rating), number(b.rating), -1));
    case "newest":
      return sorted.sort((a, b) => compare(number(a.year), number(b.year), -1));
    case "oldest":
      return sorted.sort((a, b) => compare(number(a.year), number(b.year), 1));
    case "title":
      return sorted.sort(byTitle);
    default:
      return sorted;
  }
}
