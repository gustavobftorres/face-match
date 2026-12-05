export type SelectableEvent = {
  id: string;
  slug: string;
  index_status: string;
};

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
