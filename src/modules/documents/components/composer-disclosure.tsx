"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneFab } from "@/components/layout/phone-fab";
import { DocumentComposer } from "@/modules/documents/components/document-composer";
import type { DocumentComposerOptions } from "@/modules/documents/services/document-composer-options";

/** The anchor every deep link into the composer uses (profile, dashboard, generate redirect). */
export const COMPOSER_HASH = "#dokument-i-ri";
const OPEN_EVENT = "pagapro:open-composer";

/**
 * The composer is opened on demand instead of sitting above the register.
 * It opens itself when a deep link asks for it — a `category` param (server
 * decides `defaultOpen`) or the `#dokument-i-ri` hash — and whenever a link to
 * that hash, or the sub-bar's button, is clicked.
 */
function ComposerDisclosure({
  defaultOpen,
  children,
}: {
  defaultOpen: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDivElement>(null);

  const reveal = useCallback(() => {
    setOpen(true);
    // After the panel has rendered.
    window.setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }, []);

  useEffect(() => {
    if (window.location.hash === COMPOSER_HASH) reveal();
    const onHash = () => {
      if (window.location.hash === COMPOSER_HASH) reveal();
    };
    const onClick = (event: MouseEvent) => {
      // Also the menu's "/dokumentet?category=…#dokument-i-ri" links, once the
      // panel is already mounted for that kind (no remount, no hashchange).
      const anchor = (event.target as Element | null)?.closest?.(`a[href$="${COMPOSER_HASH}"]`);
      if (anchor instanceof HTMLAnchorElement && anchor.pathname === window.location.pathname) reveal();
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener(OPEN_EVENT, reveal);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(OPEN_EVENT, reveal);
      document.removeEventListener("click", onClick);
    };
  }, [reveal]);

  const close = useCallback(() => {
    setOpen(false);
    if (window.location.hash === COMPOSER_HASH) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  return (
    <div ref={ref} className="scroll-mt-14">
      {open ? <div className="pb-4 pt-4">{children(close)}</div> : null}
    </div>
  );
}

/** Sub-bar action: opens the composer on this page. */
export function OpenComposerButton() {
  return (
    <Button size="default" asChild>
      <a
        href={COMPOSER_HASH}
        onClick={(event) => {
          event.preventDefault();
          window.dispatchEvent(new Event(OPEN_EVENT));
        }}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        Krijo dokument
      </a>
    </Button>
  );
}

/** Phones: the same action as a floating button above the bottom bar. */
export function OpenComposerFab() {
  return (
    <PhoneFab icon={Plus} label="Krijo dokument" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))} />
  );
}

/** The composer, opened on demand (see ComposerDisclosure). */
export function DocumentComposerPanel(props: {
  options: DocumentComposerOptions;
  initialCategory?: string;
  initialEmployeeId?: string;
  defaultOpen: boolean;
}) {
  return (
    <ComposerDisclosure defaultOpen={props.defaultOpen}>
      {(close) => (
        <DocumentComposer
          options={props.options}
          initialCategory={props.initialCategory}
          initialEmployeeId={props.initialEmployeeId}
          onClose={close}
        />
      )}
    </ComposerDisclosure>
  );
}
