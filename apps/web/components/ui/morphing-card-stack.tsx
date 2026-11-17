"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { LayoutGroup, motion, useReducedMotion, type PanInfo } from "framer-motion";
import { Grid3X3, Layers, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";

export type LayoutMode = "stack" | "grid" | "list";

export interface CardData {
  id: string;
  title: string;
  description: string;
  icon?: ReactNode;
  color?: string;
  href?: string;
  preview?: ReactNode;
}

export interface MorphingCardStackProps {
  cards?: CardData[];
  className?: string;
  defaultLayout?: LayoutMode;
  onCardClick?: (card: CardData) => void;
}

const layoutIcons = { stack: Layers, grid: Grid3X3, list: LayoutList };
const layoutClasses = {
  stack: "relative h-[23rem]",
  grid: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3",
  list: "flex flex-col gap-2",
};

const SWIPE_DISTANCE = 50;
const SWIPE_POWER = 1000;
const STEP = 8; // px each card behind the top one is shifted

export function Component({
  cards = [],
  className,
  defaultLayout = "stack",
  onCardClick,
}: MorphingCardStackProps) {
  const [layout, setLayout] = useState<LayoutMode>(defaultLayout);
  const [activeIndex, setActiveIndex] = useState(0);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const swiped = useRef(false);
  const reduceMotion = useReducedMotion();

  if (cards.length === 0) return null;
  const active = activeIndex % cards.length;
  const stacked = layout === "stack";
  const canShuffle = stacked && cards.length > 1;
  const shuffle = () => setActiveIndex((index) => (index + 1) % cards.length);

  function finishDrag(event: MouseEvent | TouchEvent | PointerEvent, { offset, velocity }: PanInfo) {
    if (event.type.endsWith("cancel")) return;
    if (Math.abs(offset.x) >= SWIPE_DISTANCE || Math.abs(offset.x * velocity.x) >= SWIPE_POWER) {
      shuffle();
    }
  }

  return (
    <section className={cn("space-y-4", className)} aria-label="Explore featured tools">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Featured tools</h2>
        <div className="flex gap-1 rounded-lg bg-secondary p-1" role="group" aria-label="Tool layout">
          {(Object.keys(layoutIcons) as LayoutMode[]).map((mode) => {
            const Icon = layoutIcons[mode];
            return (
              <button
                key={mode}
                type="button"
                aria-label={`Switch to ${mode} layout`}
                aria-pressed={layout === mode}
                onClick={() => setLayout(mode)}
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-card",
                  layout === mode && "bg-primary text-primary-foreground hover:bg-accent-hover",
                )}
              >
                <Icon size={17} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <LayoutGroup>
        <div
          className={cn(layoutClasses[layout], canShuffle && "rounded-xl focus-visible:outline-2 focus-visible:outline-primary")}
          role={canShuffle ? "group" : undefined}
          aria-label={canShuffle ? "Featured tool cards. Swipe or press Enter or Space to reveal the next card." : undefined}
          tabIndex={canShuffle ? 0 : undefined}
          onKeyDown={canShuffle ? (event) => {
            if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            if (!event.repeat) shuffle();
          } : undefined}
        >
          {cards.map((card, index) => {
            const position = (index - active + cards.length) % cards.length;
            const covered = stacked && position !== 0;
            const depth = covered ? Math.min(position, 2) : 0;
            const expanded = expandedCard === card.id;

            return (
              <motion.div
                key={card.id}
                layout={!reduceMotion}
                aria-hidden={covered || undefined}
                inert={covered}
                className={cn(
                  "min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
                  stacked
                    ? "absolute left-0 top-0 h-[calc(100%-1rem)] w-[calc(100%-1rem)] shadow-lg"
                    : "relative",
                  covered && "pointer-events-none",
                  canShuffle && !covered && "cursor-grab active:cursor-grabbing",
                  expanded && !covered && "ring-2 ring-primary",
                )}
                style={{
                  zIndex: stacked ? cards.length - position : undefined,
                  touchAction: canShuffle && !covered ? "pan-y" : undefined,
                  backgroundColor: card.color ?? "#FFFFFF",
                }}
                initial={false}
                animate={{
                  opacity: covered && position > 2 ? 0 : 1,
                  x: depth * STEP,
                  y: depth * STEP,
                  rotate: stacked && !reduceMotion ? (position - 1) * 2 : 0,
                }}
                transition={
                  reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 28 }
                }
                drag={canShuffle && !covered ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.35}
                dragMomentum={false}
                whileDrag={reduceMotion ? undefined : { scale: 1.02 }}
                onPointerDown={() => {
                  swiped.current = false;
                }}
                onDragStart={() => {
                  swiped.current = true;
                }}
                onDragEnd={finishDrag}
              >
                <div
                  className={cn(
                    "flex gap-3 p-4",
                    stacked && "h-full flex-col sm:p-6",
                    layout === "grid" && "flex-col",
                    layout === "list" && "flex-row flex-wrap items-center gap-x-4",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {card.icon && (
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-primary"
                        aria-hidden="true"
                      >
                        {card.icon}
                      </span>
                    )}
                    <div className="min-w-0">
                      <h3 className={cn("font-semibold leading-tight", stacked ? "text-xl" : "text-sm")}>
                        {card.title}
                      </h3>
                      <p className="mt-1 text-sm leading-snug text-muted-foreground">{card.description}</p>
                    </div>
                  </div>

                  {stacked && card.preview && <div className="flex-1">{card.preview}</div>}

                  {card.href ? (
                    <Link
                      className={cn("text-link self-start text-sm", stacked && "mt-auto")}
                      href={card.href}
                      draggable={false}
                      aria-label={`Open ${card.title}`}
                      onClick={(event) => {
                        if (swiped.current && event.detail !== 0) {
                          event.preventDefault();
                          return;
                        }
                        onCardClick?.(card);
                      }}
                    >
                      Open tool <span aria-hidden="true">→</span>
                    </Link>
                  ) : (
                    <button
                      className={cn("text-link self-start text-sm", stacked && "mt-auto")}
                      type="button"
                      aria-pressed={expanded}
                      onClick={(event) => {
                        if (swiped.current && event.detail !== 0) return;
                        setExpandedCard(expanded ? null : card.id);
                        onCardClick?.(card);
                      }}
                    >
                      {expanded ? "Deselect" : "Select"} {card.title}
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </LayoutGroup>

      {canShuffle && (
        <span className="sr-only" role="status">
          {cards[active].title}, {active + 1} of {cards.length}
        </span>
      )}
    </section>
  );
}
