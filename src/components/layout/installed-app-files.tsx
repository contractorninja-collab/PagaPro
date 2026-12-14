"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Printer, Share2, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

/**
 * Keeps file links inside the installed app.
 *
 * Installed from the home screen (display-mode standalone), a phone has no
 * tabs: every `target="_blank"` link to a payslip, ATK file or print view was
 * handed to Safari/Chrome and the user left PagaPRO. Here, only in that mode,
 * same-origin `/api/` links that open a new tab or carry `download` are
 * fetched in place instead:
 *
 * - files (PDF, Excel, CSV…) go to the phone's share sheet — Save to Files,
 *   Print, WhatsApp, Mail — or, where there is none, are saved directly;
 * - HTML print views open in a full-screen viewer with Print and close.
 *
 * In a normal browser tab nothing changes: links behave as written.
 */

type Ready =
  | { kind: "file"; file: File }
  | { kind: "html"; url: string; title: string };

function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

/** `attachment; filename="P%C3%ABrmbledhje.pdf"` → `Përmbledhje.pdf`. */
export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const raw = (star?.[1] ?? plain?.[1] ?? "").trim().replace(/^"|"$/g, "");
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function saveDirectly(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function canShareFile(file: File): boolean {
  return typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}

export function InstalledAppFiles() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const deliver = useCallback(async (file: File) => {
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: file.name });
        return;
      } catch (e) {
        // The user closed the sheet: done. Anything else — usually iOS saying
        // the tap that started this is too old after the fetch — gets a sheet
        // with a fresh button to tap.
        if (e instanceof DOMException && e.name === "AbortError") return;
        setReady({ kind: "file", file });
        return;
      }
    }
    saveDirectly(file);
  }, []);

  useEffect(() => {
    const onClick = async (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
      const opensElsewhere = anchor.target === "_blank" || anchor.hasAttribute("download");
      if (!opensElsewhere) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return;
      if (!isInstalledApp()) return;

      event.preventDefault();
      setError(null);
      setBusy(true);
      try {
        const res = await fetch(url.toString(), { credentials: "same-origin" });
        if (!res.ok) {
          // Routes refuse with {"error": "…"} in Albanian (e.g. a payroll not
          // yet approved); say that rather than a generic failure.
          const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
          setError(typeof body?.error === "string" ? body.error : "Skedari nuk u hap. Provoni përsëri.");
          return;
        }
        const type = res.headers.get("Content-Type") ?? "";
        const fallback = url.pathname.split("/").filter(Boolean).pop() ?? "dokument";
        if (type.includes("text/html")) {
          // Shown from the copy already fetched: the app sends X-Frame-Options
          // DENY, so the print URL itself cannot be framed. <base> keeps its
          // relative images and styles pointing at the app.
          const raw = await res.text();
          const base = `<base href="${window.location.origin}/">`;
          const html = /<head[^>]*>/i.test(raw) ? raw.replace(/<head[^>]*>/i, (m) => `${m}${base}`) : base + raw;
          const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
          setReady({ kind: "html", url: blobUrl, title: anchor.textContent?.trim() || "Dokumenti" });
          return;
        }
        const blob = await res.blob();
        const name = filenameFromDisposition(res.headers.get("Content-Disposition"), fallback);
        await deliver(new File([blob], name, { type: blob.type || type }));
      } catch {
        setError("Skedari nuk u hap. Provoni përsëri.");
      } finally {
        setBusy(false);
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [deliver]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(t);
  }, [error]);

  const close = () => {
    if (ready?.kind === "html") URL.revokeObjectURL(ready.url);
    setReady(null);
  };

  return (
    <>
      {busy || error ? (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-sm items-center gap-2.5 rounded-lg bg-brand-navy px-4 py-3 text-[14px] text-white shadow-lg"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          <span className="flex-1">{busy ? "Po hapet skedari…" : error}</span>
          {error ? (
            <button type="button" aria-label="Mbyll" onClick={() => setError(null)} className="-mr-1 p-1">
              <X className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}

      <Sheet open={ready?.kind === "file"} onOpenChange={(o) => (o ? null : close())}>
        <SheetContent side="bottom" onOpenAutoFocus={(e) => e.preventDefault()} className="px-4 pb-6 pt-5">
          <SheetTitle className="text-[16px]">Skedari është gati</SheetTitle>
          <p className="mt-1 truncate text-[13px] text-ink-500">
            {ready?.kind === "file" ? ready.file.name : ""}
          </p>
          <Button
            type="button"
            className="mt-4 h-11 w-full text-[15px]"
            onClick={() => {
              if (ready?.kind !== "file") return;
              const file = ready.file;
              setReady(null);
              void navigator.share({ files: [file], title: file.name }).catch(() => saveDirectly(file));
            }}
          >
            <Share2 className="mr-2 h-4 w-4" aria-hidden />
            Ruaj ose ndaj
          </Button>
        </SheetContent>
      </Sheet>

      {ready?.kind === "html" ? (
        <div className="fixed inset-0 z-[70] flex flex-col bg-white pt-[env(safe-area-inset-top)]">
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-2">
            <button
              type="button"
              onClick={close}
              aria-label="Mbyll"
              className="flex h-10 w-10 items-center justify-center rounded-md text-ink-700 active:bg-fill-faint"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink-900">{ready.title}</span>
            <Button
              type="button"
              variant="secondary"
              className="h-10 px-3 text-[14px]"
              onClick={() => frameRef.current?.contentWindow?.print()}
            >
              <Printer className="mr-1.5 h-4 w-4" aria-hidden />
              Printo
            </Button>
          </div>
          <iframe ref={frameRef} src={ready.url} title={ready.title} className="min-h-0 w-full flex-1 border-0" />
        </div>
      ) : null}
    </>
  );
}
