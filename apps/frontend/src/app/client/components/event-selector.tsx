import { motion, useReducedMotion } from "framer-motion";
import { Check, Images } from "lucide-react";
import { PublicEvent } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";
import { springs } from "@/lib/animations";

interface EventSelectorProps {
  events: PublicEvent[];
  selectedEventId: string | null;
  onSelectEvent: (event: PublicEvent) => void;
  isLoading: boolean;
  theme: ClientThemeConfig;
}

export function EventSelector({
  events,
  selectedEventId,
  onSelectEvent,
  isLoading,
  theme,
}: EventSelectorProps) {
  const prefersReducedMotion = useReducedMotion();

  if (isLoading) {
    return (
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1">
        {[1, 2].map((item) => (
          <div
            key={item}
            className="h-11 w-48 shrink-0 rounded-full animate-pulse"
            style={{ backgroundColor: theme.surfaceMutedBg }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1">
      {events.map((eventItem, index) => {
        const isSelected = eventItem.id === selectedEventId;
        const dotColor = theme.dotPalette[index % theme.dotPalette.length];

        return (
          <motion.button
            key={eventItem.id}
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            transition={springs.buttonPress}
            onClick={() => onSelectEvent(eventItem)}
            className={`relative snap-start shrink-0 inline-flex items-center gap-2.5 min-h-[42px] px-4 py-2 border text-left transition-colors cursor-pointer ${theme.buttonRadiusClass}`}
            style={{
              borderColor: isSelected ? theme.ink : theme.border,
              backgroundColor: isSelected ? theme.ink : theme.canvasBg,
              color: isSelected ? theme.surfaceBg : theme.ink,
            }}
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
            />
            <span className="text-xs sm:text-sm font-medium whitespace-nowrap">{eventItem.name}</span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] opacity-75 whitespace-nowrap ${
                theme.isMonoMeta ? "font-mono" : ""
              }`}
            >
              <Images className="h-3 w-3" />
              {eventItem.photo_count}
            </span>
            {isSelected && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full"
                style={{ backgroundColor: theme.accent, color: theme.ink }}
              >
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
