"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowRight, CornerDownLeft, FileText, Search, Settings2, User, Zap } from "lucide-react";
import { useCan } from "@/components/layout/capability-provider";
import { cn } from "@/lib/utils";
import { listPaletteEmployeesAction } from "@/modules/employees/actions/employee-palette-actions";
import {
  buildPaletteCommands,
  filterPalette,
  type PaletteCommand,
  type PaletteEmployee,
} from "./palette-items";

/**
 * Ctrl+K / ⌘K anywhere in the app: jump to an employee, a page or a settings
 * section, or start a common action. Also opened by "/" (when not typing) and
 * by the search box in the top bar.
 *
 * Built on the Radix dialog the app already ships rather than a new dependency;
 * the list is a WAI-ARIA combobox + listbox, driven by arrow keys and Enter.
 */

interface PaletteControl {
  open: () => void;
}

const PaletteContext = createContext<PaletteControl>({ open: () => {} });

export function useCommandPalette(): PaletteControl {
  return useContext(PaletteContext);
}

type Row =
  | { kind: "employee"; key: string; employee: PaletteEmployee }
  | { kind: "command"; key: string; command: PaletteCommand };

const GROUP_ICON = {
  Veprime: Zap,
  Faqet: FileText,
  Konfigurimet: Settings2,
} as const;

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function CommandPaletteProvider({
  timeClockEnabled,
  children,
}: {
  timeClockEnabled: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [employees, setEmployees] = useState<PaletteEmployee[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const abilities = {
    employeesWrite: useCan("employees.write"),
    documentsWrite: useCan("documents.write"),
    leaveWrite: useCan("leave.write"),
    payrollPrepare: useCan("payroll.prepare"),
    companySettings: useCan("company.settings"),
    timeClockEnabled,
  };
  const abilityKey = Object.values(abilities).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- abilityKey stands for the object
  const commands = useMemo(() => buildPaletteCommands(abilities), [abilityKey]);

  const openPalette = useCallback(() => setOpen(true), []);

  // Global shortcuts. Ctrl/⌘+K toggles even from inside an input — that is the
  // convention people know; "/" only opens when nothing is being typed.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Fresh roster on every open — hires and terminations since the last one
  // should show — while the previous list keeps the palette usable meanwhile.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void listPaletteEmployeesAction().then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setEmployees(r.data);
        setLoadError(null);
      } else {
        setLoadError(r.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const results = useMemo(
    () => filterPalette(query, commands, employees ?? []),
    [query, commands, employees],
  );

  const rows: Row[] = useMemo(
    () => [
      ...results.employees.map((e) => ({ kind: "employee" as const, key: `e-${e.id}`, employee: e })),
      ...results.commands.map((c) => ({ kind: "command" as const, key: c.id, command: c })),
      // What the old top-bar search did: the full employee list, filtered.
      ...(query.trim()
        ? [
            {
              kind: "command" as const,
              key: "search-employees",
              command: {
                id: "search-employees",
                group: "Faqet" as const,
                label: `Kërko «${query.trim()}» te lista e punonjësve`,
                href: `/punonjesit?q=${encodeURIComponent(query.trim())}`,
              },
            },
          ]
        : []),
    ],
    [results, query],
  );

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  function choose(row: Row | undefined) {
    if (!row) return;
    close();
    if (row.kind === "employee") {
      router.push(`/punonjesit/${row.employee.id}`);
      return;
    }
    const { href, sameRouteEvent } = row.command;
    const path = href.split(/[?#]/)[0];
    // Next's router does not fire `hashchange`, so a hash target on the page
    // already open is reached through the event that page listens for.
    if (sameRouteEvent && pathname === path) {
      window.dispatchEvent(new Event(sameRouteEvent));
      return;
    }
    router.push(href);
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (rows.length === 0 ? 0 : (i + 1) % rows.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (rows.length === 0 ? 0 : (i - 1 + rows.length) % rows.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(rows[active]);
    }
  }

  const control = useMemo(() => ({ open: openPalette }), [openPalette]);
  const activeId = rows[active] ? `palette-opt-${rows[active].key}` : undefined;

  // Group headers are drawn where the group changes; the index stays flat so
  // the arrow keys walk the whole list in one sequence.
  let lastGroup: string | null = null;

  return (
    <PaletteContext.Provider value={control}>
      {children}
      <DialogPrimitive.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink-900/30 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-[12vh] z-50 flex max-h-[70vh] w-[calc(100%-2rem)] max-w-[600px] -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-line bg-white shadow-[0_24px_60px_rgba(15,23,42,0.22)] focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98]"
          >
            <DialogPrimitive.Title className="sr-only">Kërko në PagaPRO</DialogPrimitive.Title>
            <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line px-4">
              <Search className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="Kërko punonjës, faqe ose veprim…"
                role="combobox"
                aria-expanded
                aria-controls="palette-list"
                aria-activedescendant={activeId}
                aria-autocomplete="list"
                aria-label="Kërko punonjës, faqe ose veprim"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink-900 placeholder:text-ink-400 focus:outline-none"
              />
              <kbd className="hidden rounded border border-line bg-fill-faint px-1.5 text-[10.5px] font-medium text-ink-500 sm:inline">
                Esc
              </kbd>
            </div>

            <div ref={listRef} id="palette-list" role="listbox" aria-label="Rezultatet" className="min-h-0 flex-1 overflow-y-auto py-1">
              {rows.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-ink-500">
                  {employees === null && !loadError
                    ? "Duke ngarkuar…"
                    : `Asgjë për «${query.trim()}».`}
                </p>
              ) : (
                rows.map((row, index) => {
                  const group = row.kind === "employee" ? "Punonjësit" : row.command.group;
                  const header = group !== lastGroup ? group : null;
                  lastGroup = group;
                  const selected = index === active;
                  return (
                    <div key={row.key} role="presentation">
                      {header ? (
                        <p
                          role="presentation"
                          className="px-4 pb-1 pt-2 text-[11px] font-medium text-ink-400"
                        >
                          {header}
                        </p>
                      ) : null}
                      <div
                        id={`palette-opt-${row.key}`}
                        role="option"
                        aria-selected={selected}
                        data-index={index}
                        onMouseMove={() => setActive(index)}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(row)}
                        className={cn(
                          "mx-1.5 flex h-9 cursor-pointer items-center gap-2.5 rounded-btn px-2.5 text-[13px]",
                          selected ? "bg-fill text-ink-900" : "text-ink-700",
                        )}
                      >
                        {row.kind === "employee" ? (
                          <EmployeeRow employee={row.employee} />
                        ) : (
                          <CommandRow command={row.command} />
                        )}
                        {selected ? (
                          <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden />
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
              {loadError ? (
                <p className="px-4 py-2 text-[12px] text-tone-danger-fg">
                  Punonjësit nuk u ngarkuan: {loadError}
                </p>
              ) : null}
            </div>

            <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-fill-faint px-4 text-[11px] text-ink-500">
              <span>
                <kbd className="font-sans">↑↓</kbd> lëviz
              </span>
              <span>
                <kbd className="font-sans">Enter</kbd> hap
              </span>
              <span className="ml-auto hidden sm:inline">
                Shkurtore: <kbd className="font-sans">Ctrl K</kbd> ose <kbd className="font-sans">/</kbd>
              </span>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </PaletteContext.Provider>
  );
}

function EmployeeRow({ employee }: { employee: PaletteEmployee }) {
  const sub = [employee.jobTitle, employee.departmentName].filter(Boolean).join(" · ");
  return (
    <>
      <User className="h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className={cn("font-medium", !employee.isActive && "text-ink-500")}>{employee.name}</span>
        {sub ? <span className="ml-2 text-ink-400">{sub}</span> : null}
      </span>
      {employee.isContractor ? (
        <span className="shrink-0 rounded bg-fill px-1.5 text-[10.5px] text-ink-500">Kontraktor</span>
      ) : null}
      {employee.statusLabel ? (
        <span className="shrink-0 rounded bg-fill px-1.5 text-[10.5px] text-ink-500">
          {employee.statusLabel}
        </span>
      ) : null}
    </>
  );
}

function CommandRow({ command }: { command: PaletteCommand }) {
  const Icon = GROUP_ICON[command.group];
  return (
    <>
      <Icon
        className={cn(
          "h-3.5 w-3.5 shrink-0",
          command.group === "Veprime" ? "text-brand-blue" : "text-ink-400",
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate font-medium">{command.label}</span>
      {command.hint ? (
        <span className="hidden shrink-0 items-center gap-1 text-[12px] text-ink-400 sm:inline-flex">
          {command.hint}
          <ArrowRight className="h-3 w-3" aria-hidden />
        </span>
      ) : null}
    </>
  );
}

/**
 * The top bar's search field, now a button that opens the palette. Shows ⌘K
 * on Apple keyboards — decided after mount, so the server and the first client
 * render agree.
 */
export function CommandPaletteTrigger() {
  const { open } = useCommandPalette();
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Kërko (Ctrl+K)"
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-7 w-[200px] items-center gap-2 rounded-btn bg-white/[0.07] px-2.5 text-left transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 lg:flex"
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        <span className="flex-1 truncate text-[12.5px] text-slate-500">Kërko…</span>
        <kbd className="rounded border border-white/15 px-1 font-sans text-[10.5px] text-slate-400">
          {mac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      <button
        type="button"
        onClick={open}
        aria-label="Kërko"
        className="flex h-7 w-7 items-center justify-center rounded-btn text-slate-300 transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 lg:hidden"
      >
        <Search className="h-4 w-4" aria-hidden />
      </button>
    </>
  );
}
