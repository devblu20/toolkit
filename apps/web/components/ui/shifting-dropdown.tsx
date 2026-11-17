"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronDown } from "lucide-react";

type NavigationLink = { label: string; href: string };
type NavigationTab = {
  label: string;
  groups: { label?: string; links: NavigationLink[] }[];
  footer?: NavigationLink;
};

function DropdownPanel({ tab, id, labelledBy, direction, offset, mobile, onNavigate }: {
  tab: NavigationTab; id: string; labelledBy: string; direction: number; offset: number;
  mobile: boolean; onNavigate: () => void;
}) {
  const reduced = useReducedMotion();
  const present = useIsPresent();
  return <motion.div className={`shifting-panel ${mobile ? "shifting-panel-mobile" : ""}`}
    id={id} aria-labelledby={labelledBy} role="group" inert={!present}
    initial={reduced ? false : { opacity: 0, y: mobile ? 0 : 6 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.12 } }}
    transition={{ duration: reduced ? 0 : 0.18 }}>
    {!mobile && <motion.span aria-hidden="true" className="shifting-nub"
      initial={false} animate={{ left: offset }} transition={{ duration: reduced ? 0 : 0.22 }} />}
    <div className="overflow-hidden">
      <motion.div key={tab.label} initial={reduced ? false : { opacity: 0, x: mobile ? 0 : direction * 34 }}
        animate={{ opacity: 1, x: 0 }} transition={{ duration: reduced ? 0 : 0.22, ease: "easeOut" }}>
        <div className={`grid gap-3 ${tab.groups.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {tab.groups.map((group) => <div key={group.label ?? tab.label}>
            {group.label && <h2 className="mb-1 px-2 text-xs font-semibold text-foreground">{group.label}</h2>}
            {group.links.map((link) => <Link key={link.href} href={link.href} onClick={onNavigate}
              className="shifting-link">{link.label}</Link>)}
          </div>)}
        </div>
        {tab.footer && <Link href={tab.footer.href} onClick={onNavigate}
          className="mt-3 flex w-fit items-center gap-1 px-2 text-sm font-semibold text-primary">
          {tab.footer.label}<ArrowRight size={15} aria-hidden="true" />
        </Link>}
      </motion.div>
    </div>
  </motion.div>;
}

export function ShiftingDropDown({ tabs, mobile = false, onNavigate }: {
  tabs: NavigationTab[]; mobile?: boolean; onNavigate?: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [direction, setDirection] = useState(0);
  const [offset, setOffset] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const triggers = useRef<Array<HTMLButtonElement | null>>([]);
  const panelId = useId();
  const focusPanel = useRef(false);
  const close = () => setSelected(null);

  useEffect(() => {
    if (selected === null) return;
    if (focusPanel.current) {
      focusPanel.current = false;
      nav.current?.querySelector<HTMLAnchorElement>(".shifting-panel:not([inert]) a")?.focus();
    }
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !nav.current?.contains(event.target)) setSelected(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [selected]);

  function show(index: number) {
    if (selected === index) return;
    const trigger = triggers.current[index];
    if (!mobile && trigger) setOffset(trigger.offsetLeft + trigger.offsetWidth / 2);
    setDirection(selected === null ? 0 : Math.sign(index - selected));
    setSelected(index);
  }

  function renderPanel(index: number) {
    return <DropdownPanel key="panel" tab={tabs[index]} id={mobile ? `${panelId}-${index}` : panelId} labelledBy={`${panelId}-trigger-${index}`}
      direction={direction} offset={offset} mobile={mobile} onNavigate={() => { close(); onNavigate?.(); }} />;
  }

  return <nav ref={nav} className={mobile ? "shifting-mobile" : "nav-links shifting-nav"}
    aria-label={mobile ? "Mobile navigation" : "Main navigation"}
    onPointerLeave={(event) => {
      if (!mobile && event.pointerType === "mouse" && !nav.current?.querySelector(".shifting-panel :focus-visible")) close();
    }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={(event) => {
      if (event.key !== "Escape" || selected === null) return;
      event.preventDefault();
      event.stopPropagation();
      triggers.current[selected]?.focus();
      close();
    }}>
    {tabs.map((tab, index) => <div key={tab.label}>
      <button ref={(element) => { triggers.current[index] = element; }} id={`${panelId}-trigger-${index}`}
        type="button" className="shifting-trigger" aria-expanded={selected === index}
        aria-controls={selected === index ? (mobile ? `${panelId}-${index}` : panelId) : undefined}
        onPointerEnter={(event) => { if (!mobile && event.pointerType === "mouse") show(index); }}
        onClick={(event) => {
          const pointer = event.nativeEvent;
          const touch = pointer instanceof PointerEvent && (pointer.pointerType === "touch" || pointer.pointerType === "pen");
          if (selected === index) {
            if (mobile || event.detail === 0 || touch) close();
          } else {
            focusPanel.current = event.detail === 0;
            show(index);
          }
        }}>
        {tab.label}<ChevronDown size={15} aria-hidden="true" />
      </button>
      {mobile && <AnimatePresence>{selected === index && renderPanel(index)}</AnimatePresence>}
    </div>)}
    {!mobile && <AnimatePresence>{selected !== null && renderPanel(selected)}</AnimatePresence>}
  </nav>;
}
