import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Images } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicEvent } from "@/lib/tenant-api";
import { ClientBrandMark } from "@/themes/brand-marks";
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

  if (events.length === 0) {
    return (
      <div
        className="rounded-2xl border border-dashed p-8 sm:p-10 text-center"
        style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
      >
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border mb-4"
          style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
        >
          <ClientBrandMark themeKey={theme.key} size={24} />
        </div>
        <h3 className="text-lg font-semibold" style={{ color: theme.ink }}>
          {theme.emptyStateTitle}
        </h3>
        <p className="mt-1.5 text-sm max-w-md mx-auto" style={{ color: theme.inkMuted }}>
          {theme.emptyStateBody}
        </p>
        <Link
          to="/painel"
          className={`mt-5 inline-flex items-center gap-1.5 h-10 px-5 text-xs sm:text-sm font-medium transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
          style={{ backgroundColor: theme.primary, color: theme.primaryText }}
        >
          <span>Acessar painel do cliente</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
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
