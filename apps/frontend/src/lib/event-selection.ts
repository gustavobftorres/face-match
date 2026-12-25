export type SelectableEvent = {
  id: string;
  slug: string;
  index_status: string;
};

export type FilterableEvent = {
  name: string;
  slug: string;
  description?: string | null;
  delivery_mode?: "free" | "paid";
};

export type EventDeliveryFilter = "all" | "free" | "paid";

export type EventSelection<T extends SelectableEvent> = {
  event: T | null;
  linkedEventUnavailable: boolean;
};

export function resolveEventSelection<T extends SelectableEvent>(
  events: readonly T[],
  eventSlug?: string | null
): EventSelection<T> {
  if (eventSlug) {
    const matched = events.find((item) => item.slug === eventSlug || item.id === eventSlug) ?? null;
    return { event: matched, linkedEventUnavailable: matched === null };
  }
  const fallback = events.find((item) => item.index_status === "ready") ?? events[0] ?? null;
  return { event: fallback, linkedEventUnavailable: false };
}

export function filterPublicEvents<T extends FilterableEvent>(
  events: readonly T[],
  query: string,
  deliveryFilter: EventDeliveryFilter = "all"
): T[] {
  const normalizedQuery = query.trim().toLowerCase();
  return events.filter((item) => {
    const mode = item.delivery_mode ?? "free";
    if (deliveryFilter !== "all" && mode !== deliveryFilter) return false;
    if (!normalizedQuery) return true;
    return (
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.slug.toLowerCase().includes(normalizedQuery) ||
      (item.description || "").toLowerCase().includes(normalizedQuery)
    );
  });
}
