"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, Paperclip } from "lucide-react";
import type { EmployeeDocumentCategory, EmployeeDocumentType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { uploadEmployeeDocumentAction } from "@/modules/employee-documents/actions/employee-document-actions";
import {
  ALLOWED_EMPLOYEE_DOCUMENT_MIME,
  MAX_EMPLOYEE_DOCUMENT_BYTES,
} from "@/modules/employee-documents/services/employee-document-file";
import {
  EMPLOYEE_DOCUMENT_CATEGORY_LABELS,
  EMPLOYEE_DOCUMENT_CATEGORY_ORDER,
} from "@/modules/employee-documents/components/employee-document-labels";
import {
  DOCUMENT_TYPE_CATEGORY,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPE_ORDER,
  DOCUMENT_TYPES_WITH_EXPIRY,
} from "@/modules/employee-documents/helpers/document-types";

const FIELD =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const SENSITIVE: readonly EmployeeDocumentCategory[] = ["MJEKESORE", "DISIPLINORE"];

export function EmployeeDocumentUploadDialog({
  employeeId,
  canSeeSensitive,
  request,
  onOpenChange,
  hideTrigger = false,
  onUploaded,
  subjectName,
}: {
  employeeId: string;
  /** Sensitive folders are not offered to viewers who could then not see their own upload. */
  canSeeSensitive: boolean;
  /**
   * Open the dialog with this type chosen — from the dossier checklist or a
   * "Sot për ty" task link. A new `nonce` reopens it for the same type.
   */
  request?: { type: EmployeeDocumentType; nonce: number } | null;
  onOpenChange?: (open: boolean) => void;
  /** Opened only through `request` (e.g. from a "Sot për ty" row). */
  hideTrigger?: boolean;
  /** Runs after a successful upload, before the page refreshes. */
  onUploaded?: (info: { documentId: string | undefined }) => Promise<void> | void;
  /** Whose dossier, shown in the title when the dialog opens away from the profile. */
  subjectName?: string;
}) {
  const router = useRouter();
  const types = DOCUMENT_TYPE_ORDER.filter((t) => {
    const cat = DOCUMENT_TYPE_CATEGORY[t];
    return canSeeSensitive || cat == null || !SENSITIVE.includes(cat);
  });
  const startType: EmployeeDocumentType = "ID_CARD";

  const [open, setOpenState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<EmployeeDocumentType>(startType);
  const [category, setCategory] = useState<EmployeeDocumentCategory>("TJERA");
  const [title, setTitle] = useState(DOCUMENT_TYPE_LABELS[startType]);
  const [titleTouched, setTitleTouched] = useState(false);
  const [note, setNote] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  function setOpen(next: boolean) {
    setOpenState(next);
    onOpenChange?.(next);
  }

  const requestedType = request?.type;
  const requestNonce = request?.nonce;
  useEffect(() => {
    if (!requestedType || requestNonce == null) return;
    const t = types.includes(requestedType) ? requestedType : startType;
    setDocType(t);
    setTitle(DOCUMENT_TYPE_LABELS[t]);
    setTitleTouched(false);
    setOpenState(true);
    // `types` is derived from a prop that does not change while mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedType, requestNonce]);

  const otherCategories = EMPLOYEE_DOCUMENT_CATEGORY_ORDER.filter(
    (c) => canSeeSensitive || !SENSITIVE.includes(c),
  );

  function pickType(t: EmployeeDocumentType) {
    setDocType(t);
    if (!titleTouched) setTitle(t === "OTHER" ? (file?.name.replace(/\.[^.]+$/, "") ?? "") : DOCUMENT_TYPE_LABELS[t]);
    if (!DOCUMENT_TYPES_WITH_EXPIRY.has(t)) setExpiresAt("");
  }

  function clearInputs() {
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  }

  function stageFile(f: File | null) {
    if (!f) {
      setFile(null);
      return;
    }
    if (!(f.type in ALLOWED_EMPLOYEE_DOCUMENT_MIME)) {
      toast.error("Lloji i skedarit nuk lejohet. Pranohen: PDF, JPG, PNG, WEBP, DOCX.");
      clearInputs();
      return;
    }
    if (f.size > MAX_EMPLOYEE_DOCUMENT_BYTES) {
      toast.error("Skedari është mbi 10 MB.");
      clearInputs();
      return;
    }
    setFile(f);
    if (docType === "OTHER" && !titleTouched && title.trim() === "") {
      setTitle(f.name.replace(/\.[^.]+$/, ""));
    }
  }

  function reset() {
    setFile(null);
    setDocType(startType);
    setTitle(DOCUMENT_TYPE_LABELS[startType]);
    setTitleTouched(false);
    setNote("");
    setIssuedAt("");
    setExpiresAt("");
    clearInputs();
  }

  async function submit() {
    if (!file) {
      toast.error("Zgjidhni një skedar ose bëni një foto.");
      return;
    }
    setBusy(true);
    const fd = new FormData();
    fd.set(
      "payload",
      JSON.stringify({
        employeeId,
        documentType: docType,
        category: DOCUMENT_TYPE_CATEGORY[docType] ?? category,
        title: title.trim(),
        note: note.trim() === "" ? undefined : note.trim(),
        issuedAt: issuedAt === "" ? undefined : issuedAt,
        expiresAt: expiresAt === "" ? undefined : expiresAt,
      }),
    );
    fd.set("file", file);
    let r: Awaited<ReturnType<typeof uploadEmployeeDocumentAction>>;
    try {
      r = await uploadEmployeeDocumentAction(fd);
    } catch {
      // A thrown action (oversized body, dropped connection) must not leave
      // the dialog spinning forever.
      toast.error("Ngarkimi dështoi — kontrolloni lidhjen dhe madhësinë e skedarit.");
      return;
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(`${DOCUMENT_TYPE_LABELS[docType]} u ruajt në dosje.`);
    try {
      await onUploaded?.({ documentId: r.data?.documentId });
    } finally {
      setOpen(false);
      reset();
      router.refresh();
    }
  }

  const showExpiry = DOCUMENT_TYPES_WITH_EXPIRY.has(docType) || docType === "OTHER";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      {hideTrigger ? null : (
        <DialogTrigger asChild>
          <Button type="button" size="sm">
            Ngarko dokument
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{subjectName ? `Dosja e ${subjectName}` : "Ngarko dokument në dosje"}</DialogTitle>
          <DialogDescription>
            PDF, JPG, PNG, WEBP ose DOCX, deri në 10 MB. Në telefon mund ta fotografoni direkt.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Çfarë dokumenti është?</legend>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Lloji i dokumentit">
              {types.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={docType === t}
                  onClick={() => pickType(t)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[13px] transition-colors sm:py-1 sm:text-[12.5px]",
                    docType === t
                      ? "border-brand-blue bg-brand-blue text-white"
                      : "border-line-strong bg-white text-ink-900 hover:bg-fill-faint",
                  )}
                >
                  {DOCUMENT_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </fieldset>

          {docType === "OTHER" ? (
            <div className="space-y-1">
              <Label htmlFor="ed-cat">Dosja</Label>
              <select
                id="ed-cat"
                className={FIELD}
                value={category}
                onChange={(e) => setCategory(e.target.value as EmployeeDocumentCategory)}
              >
                {otherCategories.map((c) => (
                  <option key={c} value={c}>
                    {EMPLOYEE_DOCUMENT_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <span className="text-sm font-medium">Skedari</span>
            <div className="flex flex-wrap gap-2">
              {/* Phones open the rear camera; desktops have no use for it. */}
              <Button type="button" variant="secondary" className="h-11 md:hidden" asChild>
                <label htmlFor="ed-camera" className="cursor-pointer">
                  <Camera aria-hidden />
                  Bëj foto
                </label>
              </Button>
              <Button type="button" variant="secondary" className="h-11 md:h-9" asChild>
                <label htmlFor="ed-file" className="cursor-pointer">
                  <Paperclip aria-hidden />
                  Zgjidh dokumentin
                </label>
              </Button>
            </div>
            <input
              id="ed-camera"
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => stageFile(e.target.files?.[0] ?? null)}
            />
            <input
              id="ed-file"
              ref={fileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"
              className="sr-only"
              onChange={(e) => stageFile(e.target.files?.[0] ?? null)}
            />
            <p className="truncate text-[12px] text-ink-500" aria-live="polite">
              {file ? `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB` : "Asnjë dokument i zgjedhur."}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="ed-title">Titulli</Label>
            <Input
              id="ed-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleTouched(true);
              }}
              placeholder="p.sh. Letërnjoftim"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="ed-issued">Lëshuar më</Label>
              <input
                id="ed-issued"
                type="date"
                className={FIELD}
                value={issuedAt}
                onChange={(e) => setIssuedAt(e.target.value)}
              />
            </div>
            {showExpiry ? (
              <div className="space-y-1">
                <Label htmlFor="ed-expires">Skadon më</Label>
                <input
                  id="ed-expires"
                  type="date"
                  className={FIELD}
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            ) : null}
          </div>
          {showExpiry ? (
            <p className="-mt-1.5 text-[11.5px] text-ink-500">
              Me datën e skadimit, paneli ju kujton 60 ditë më parë.
            </p>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="ed-note">Shënim (opsional)</Label>
            <Input
              id="ed-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="p.sh. origjinali në arkivin fizik"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Anulo
            </Button>
            <Button type="button" onClick={() => void submit()} disabled={busy || !file || title.trim().length < 2}>
              {busy ? "Duke ngarkuar…" : "Ruaj në dosje"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
