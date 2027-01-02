"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Archive, Brain, CalendarCheck, ChevronLeft, ClipboardCheck, FileText, FolderTree, GraduationCap, KeyRound, Layers3, Library, LogOut, Map as MapIcon, Network, Package, Route as RouteIcon, Search, UserRound, Zap, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { routeHash, type BrainView, type Route } from "@/lib/brain/routes";
import { cn } from "@/lib/utils";
import type { LibraryFilter } from "./library-view";
import { showTodayTab } from "./today-place";

/** What every view may do with the frame around it. */
export type ShellApi = {
  /** `replace` stays in place: another part of the view that is already open. */
  go: (target: Route, options?: { replace?: boolean }) => boolean;
  /** Back to where the learner came from; without such a step to the fallback. */
  leave: (fallback: Route) => void;
  openLibrary: (filter: Partial<LibraryFilter>) => void;
  openSearch: () => void;
  openTransfer: () => void;
  openKeys: () => void;
  signOut: () => void;
  transferDisabled: boolean;
};
const ShellContext = createContext<ShellApi | null>(null);
export const ShellProvider = ShellContext.Provider;
export const useShell = () => useContext(ShellContext)!;

const SECTIONS: { view: BrainView; label: string; icon: LucideIcon }[] = [
  { view: "home", label: "Start", icon: MapIcon },
  { view: "today", label: "Heute", icon: CalendarCheck },
  { view: "library", label: "Bibliothek", icon: Library },
];
// A Gebiet opens from the map, a round from Heute. The tools behind the account button belong to no section.
const sectionOf = (view: BrainView): BrainView => view === "area" ? "home" : view === "round" || view === "lesson" || view === "focus" ? "today" : view;

/** Measure the links after the label weights change, including wrapped tabs. */
export function useSlidingMarker(current: string) {
  const nav = useRef<HTMLElement>(null);
  const previous = useRef(current);
  useLayoutEffect(() => {
    const from = nav.current?.querySelector(`a[data-tab="${previous.current}"]`);
    previous.current = current;
    const marker = nav.current?.querySelector(".sb-tab-marker");
    if (!from || !marker || from.contains(marker) || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const start = from.getBoundingClientRect(), end = marker.parentElement!.getBoundingClientRect();
    if (!start.width || !end.width) return;
    marker.animate([
      { transform: `translate(${start.left - end.left}px,${start.top - end.top}px) scaleX(${start.width / end.width})` },
      { transform: "none" },
    ], { duration: 250, easing: "cubic-bezier(.22,.8,.25,1)" });
  }, [current]);
  return nav;
}

function SectionLink({ section, current, mobile }: { section: typeof SECTIONS[number]; current: BrainView; mobile?: boolean }) {
  const { view, label, icon: Icon } = section;
  const selected = current === view;
  return <ViewLink data-tab={view} to={{ view }} onClick={view === "today" ? () => showTodayTab("day") : undefined} aria-current={selected ? "page" : undefined}>
    {selected && <span className="sb-tab-marker" aria-hidden="true" />}
    {mobile && <Icon aria-hidden="true" />}{label}
  </ViewLink>;
}

/** The tools for keeping the collection in order; learning itself starts from the three sections. */
const TOOLS: { view: BrainView; label: string; icon: LucideIcon }[] = [
  { view: "tutor", label: "Tutor", icon: GraduationCap },
  { view: "thinking", label: "Denktraining", icon: Brain },
  { view: "electronics", label: "Elektronik", icon: Zap },
  { view: "flashcards", label: "Karten verwalten", icon: Layers3 },
  { view: "quizzes", label: "Tests und Verlauf", icon: ClipboardCheck },
  { view: "scripts", label: "Skripte verwalten", icon: FileText },
  { view: "collections", label: "Eigene Sammlungen", icon: Package },
  { view: "paths", label: "Lernpfade", icon: RouteIcon },
  { view: "topics", label: "Themen ordnen", icon: FolderTree },
  { view: "connections", label: "Verbindungen", icon: Network },
];

/** A real link with its own address; a plain click stays inside the app. */
export function ViewLink({ to, replace, onClick, ...props }: { to: Route; replace?: boolean } & Omit<ComponentProps<"a">, "href">) {
  const { go } = useShell();
  return <a {...props} href={routeHash(to) || "/"} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to, { replace });
  }} />;
}

function AccountMenu({ className }: { className?: string }) {
  const { go, openTransfer, openKeys, signOut, transferDisabled } = useShell();
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="secondary" size="icon" className={cn("sb-account", className)} aria-label="Konto und Einstellungen"><UserRound aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12} className="sb-menu">
      {TOOLS.map(({ view, label, icon: Icon }) => <DropdownMenuItem key={view} onSelect={() => go({ view })}><Icon aria-hidden="true" />{label}</DropdownMenuItem>)}
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={transferDisabled} onSelect={openTransfer}><Archive aria-hidden="true" />Import und Sicherung</DropdownMenuItem>
      <DropdownMenuItem onSelect={openKeys}><KeyRound aria-hidden="true" />Zugangsschlüssel</DropdownMenuItem>
      <DropdownMenuItem onSelect={signOut}><LogOut aria-hidden="true" />Abmelden</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** Desktop frame. The save state speaks up only while something is open; screen readers hear every change. */
export function AppHeader({ view, saveLabel, saving }: { view: BrainView; saveLabel: string; saving: boolean }) {
  const { openSearch } = useShell();
  const current = sectionOf(view);
  const nav = useSlidingMarker(current);
  return <header className="atlas-header">
    <div className="sb-header">
      <ViewLink to={{ view: "home" }} className="sb-brand" aria-label="Second Brain Startseite"><img src="/brand/second-brain-mark.svg" alt="" width={28} height={28} /><span>Second Brain</span></ViewLink>
      <nav ref={nav} className="sb-sections" aria-label="Hauptbereiche">
        {SECTIONS.map(section => <SectionLink key={section.view} section={section} current={current} />)}
      </nav>
      <span className={cn("save-state", saving && "is-saving", saveLabel === "Gespeichert" && "sr-only")} role="status">{saveLabel}</span>
      <button type="button" className="sb-search-field" aria-label="Suche öffnen" onClick={openSearch}><Search size={18} aria-hidden="true" /><span>Suchen</span><kbd>Strg K</kbd></button>
      <AccountMenu />
    </div>
  </header>;
}

/** Phone frame: the four places within reach of the thumb. */
export function BottomBar({ view }: { view: BrainView }) {
  const { openSearch } = useShell();
  const current = sectionOf(view);
  const nav = useSlidingMarker(current);
  const [start, today, library] = SECTIONS.map(section => <SectionLink key={section.view} section={section} current={current} mobile />);
  return <nav ref={nav} className="sb-bar" aria-label="Hauptnavigation">
    {start}{today}
    <button type="button" onClick={openSearch}><Search aria-hidden="true" />Suche</button>
    {library}
  </nav>;
}

/** Title row of a view. On phones it carries the account button, because there is no header. */
export function PageHead({ title, short, back, account = true, children }: {
  title: string; short?: string; back?: { label: string; onClick: () => void }; account?: boolean; children?: ReactNode;
}) {
  return <div className="sb-head">
    {back && <Button variant="secondary" size="icon" aria-label={back.label} title={back.label} onClick={back.onClick}><ChevronLeft aria-hidden="true" /></Button>}
    <h1>{short && short !== title ? <><span className="sb-wide">{title}</span><span className="sb-narrow">{short}</span></> : title}</h1>
    {children}
    {account && <AccountMenu className="sb-narrow" />}
  </div>;
}

/** Title row of a tool; it leads back to where the account menu was opened. */
export function ToolHead({ view, children }: { view: BrainView; children?: ReactNode }) {
  const { leave } = useShell();
  return <PageHead title={TOOLS.find(tool => tool.view === view)!.label} back={{ label: "Zurück", onClick: () => leave({ view: "home" }) }} account={false}>{children}</PageHead>;
}
