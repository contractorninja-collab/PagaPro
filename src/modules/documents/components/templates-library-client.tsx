"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, useTransition } from "react";
import { toast } from "sonner";
import { useCan } from "@/components/layout/capability-provider";
import type { DocumentCategory } from "@prisma/client";
import { Upload } from "lucide-react";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  publishDocumentTemplateVersionAction,
  setDocumentTemplateActiveAction,
  uploadDocumentTemplateVersionAction,
  updateDocumentTemplateTerminationKeyAction,
} from "@/modules/documents/actions/documents-actions";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";
import { buttonVariants } from "@/components/ui/button";
import { DocChip, docBtnPrimary, docSelect } from "@/modules/documents/components/doc-ui";

const selectClass = cn(docSelect, "w-full");

const CATEGORY_ORDER: DocumentCategory[] = ["CONTRACT", "LEAVE", "TERMINATION", "WARNING", "PAYROLL", "OTHER"];

const TH =
  "sticky top-0 z-[5] h-8 whitespace-nowrap border-b border-line bg-white px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 py-1 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const ROW_BTN = buttonVariants({ variant: "secondary", size: "sm" });

export interface TemplateVersionRow {
  id: string;
  versionNumber: number;
  isPublished: boolean;
  isMapped: boolean;
  detectionMode: string | null;
  uploadedAt: string;
  originalFilename: string | null;
  placeholderCount: number;
  blankCount: number;
}

export interface TemplateLibraryRow {
  id: string;
  name: string;
  documentCategory: DocumentCategory;
  isActive: boolean;
  terminationWorkflowKey: string | null;
  versions: TemplateVersionRow[];
}

export function TemplatesLibraryClient(props: { templates: TemplateLibraryRow[] }) {
  const canWriteDocuments = useCan("documents.write");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function refresh() {
    router.refresh();
  }

  function publish(templateId: string, versionId: string) {
    startTransition(async () => {
      const res = await publishDocumentTemplateVersionAction({ templateId, versionId });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Versioni u publikua.");
        refresh();
      }
    });
  }

  function setActive(templateId: string, isActive: boolean) {
    startTransition(async () => {
      const res = await setDocumentTemplateActiveAction({ templateId, isActive });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(isActive ? "Shablloni u aktivizua." : "Shablloni u çaktivizua.");
        refresh();
      }
    });
  }

  const total = props.templates.length;
  const ready = props.templates.filter((t) => t.versions.some((v) => v.isPublished && v.isMapped)).length;
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    templates: props.templates.filter((t) => t.documentCategory === category),
  })).filter((g) => g.templates.length > 0);

  return (
    <>
      <AppSubBar
        backHref="/dokumentet"
        backLabel="Dokumentet"
        title="Shabllonet"
        description={`${total} shabllone DOCX · ${ready} gati për gjenerim. Ngarkoni versione, maponi fushat bosh dhe publikoni versionin që përdoret.`}
        flush
        actions={
          <UploadTemplateDialog onUploaded={() => refresh()} pending={pending} startTransition={startTransition} />
        }
      />
      <div className="-mx-4 bg-white pb-2 md:-mx-6">
        {total === 0 ? (
          <p className="border-b border-line-soft px-6 py-12 text-center text-[13px] text-ink-500">
            Nuk ka shabllon ende — ngarkoni një DOCX.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  <th className={TH}>Shablloni</th>
                  <th className={TH}>Versioni</th>
                  <th className={cn(TH, "text-right")}>Placeholderë</th>
                  <th className={cn(TH, "text-right")}>Fusha bosh</th>
                  <th className={TH}>Mapimi</th>
                  <th className={TH}>Ngarkuar</th>
                  <th className={TH}>Aktiv</th>
                  <th className={cn(TH, "text-right")}>
                    <span className="sr-only">Veprime</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.category}>
                    <tr>
                      <td
                        colSpan={8}
                        className="h-7 border-b border-line-soft bg-fill-faint px-4 align-middle text-[11.5px] font-semibold uppercase tracking-[0.04em] text-ink-500 md:px-6"
                      >
                        {DOCUMENT_CATEGORY_LABELS[g.category]}
                        <span className="ml-1.5 font-normal tabular-nums text-ink-400">{g.templates.length}</span>
                      </td>
                    </tr>
                    {g.templates.map((t) =>
                      t.versions.length === 0 ? (
                        <tr key={t.id} className="hover:bg-fill-faint">
                          <td className={TD}>
                            <TemplateName t={t} />
                          </td>
                          <td colSpan={5} className={cn(TD, "text-ink-400")}>
                            Pa version
                          </td>
                          <td className={TD}>
                            <ActiveSwitch t={t} disabled={pending || !canWriteDocuments} onChange={setActive} />
                          </td>
                          <td className={TD} />
                        </tr>
                      ) : (
                        t.versions.map((v, index) => (
                          <tr key={v.id} className={cn("hover:bg-fill-faint", index > 0 && "text-ink-500")}>
                            <td className={cn(TD, "w-[34%] min-w-[280px] max-w-[420px]")}>
                              {index === 0 ? (
                                <TemplateName t={t} />
                              ) : (
                                <span className="block truncate pl-4 text-[12px] text-ink-400">
                                  Version i mëparshëm
                                </span>
                              )}
                            </td>
                            <td className={TD}>
                              <span className="inline-flex items-center gap-2">
                                <span className="font-medium tabular-nums text-ink-900">v{v.versionNumber}</span>
                                <span
                                  className="max-w-[200px] truncate text-[12px] text-ink-400"
                                  title={v.originalFilename ?? undefined}
                                >
                                  {v.originalFilename ?? "—"}
                                </span>
                              </span>
                            </td>
                            <td className={cn(TD, "text-right tabular-nums")}>{v.placeholderCount}</td>
                            <td className={cn(TD, "text-right tabular-nums")}>{v.blankCount}</td>
                            <td className={TD}>
                              {v.isMapped ? (
                                <DocChip tone="success" className="text-[12px]">
                                  Gati
                                </DocChip>
                              ) : v.blankCount > 0 || v.detectionMode === "MIXED" ? (
                                <DocChip tone="warning" className="text-[12px]">
                                  Duhet mapim
                                </DocChip>
                              ) : (
                                <span className="text-ink-400">—</span>
                              )}
                            </td>
                            <td className={cn(TD, "tabular-nums text-ink-500")}>
                              {new Date(v.uploadedAt).toLocaleString("sq-AL", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </td>
                            <td className={TD}>
                              {index === 0 ? (
                                <ActiveSwitch t={t} disabled={pending || !canWriteDocuments} onChange={setActive} />
                              ) : null}
                            </td>
                            <td className={cn(TD, "text-right")}>
                              <div className="flex items-center justify-end gap-1.5">
                                {!v.isMapped && v.blankCount > 0 && canWriteDocuments ? (
                                  <Link
                                    href={`/dokumentet/templates/${t.id}/mapping?versionId=${v.id}`}
                                    className={ROW_BTN}
                                  >
                                    Mapo fushat
                                  </Link>
                                ) : null}
                                {v.isPublished ? (
                                  <DocChip tone="success" className="text-[12px]">
                                    Publikuar
                                  </DocChip>
                                ) : (
                                  <button
                                    type="button"
                                    className={ROW_BTN}
                                    disabled={pending || !canWriteDocuments}
                                    onClick={() => publish(t.id, v.id)}
                                  >
                                    Publiko
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      ),
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function TemplateName({ t }: { t: TemplateLibraryRow }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/dokumentet/templates/${t.id}`}
        className={cn(
          "block truncate font-medium hover:text-brand-blue",
          t.isActive ? "text-ink-900" : "text-ink-400",
        )}
      >
        {t.name}
      </Link>
      {t.documentCategory === "TERMINATION" ? (
        <TerminationWorkflowKeyRow templateId={t.id} initialKey={t.terminationWorkflowKey} />
      ) : null}
    </div>
  );
}

function ActiveSwitch({
  t,
  disabled,
  onChange,
}: {
  t: TemplateLibraryRow;
  disabled: boolean;
  onChange: (templateId: string, isActive: boolean) => void;
}) {
  return (
    <Switch
      checked={t.isActive}
      disabled={disabled}
      onCheckedChange={(v) => onChange(t.id, v)}
      aria-label={t.isActive ? `Çaktivizo ${t.name}` : `Aktivizo ${t.name}`}
    />
  );
}

function UploadTemplateDialog(props: {
  onUploaded: () => void;
  pending: boolean;
  startTransition: (fn: () => void) => void;
}) {
  const canWriteDocuments = useCan("documents.write");
  if (!canWriteDocuments) return null;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={docBtnPrimary}>
          <Upload className="h-3.5 w-3.5" aria-hidden />
          Ngarko DOCX
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ngarko version DOCX</DialogTitle>
          <DialogDescription>
            Versioni i ri është i numëruar automatikisht. Për shabllon të ri plotësoni emrin dhe kategorinë.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 py-2"
          action={(fd) => {
            props.startTransition(async () => {
              const res = await uploadDocumentTemplateVersionAction(fd);
              if (!res.ok) toast.error(res.error);
              else {
                const blankCount = res.data?.blankCount ?? 0;
                const needsMapping = res.data?.needsMapping ?? false;
                toast.success(
                  `U ngarkua. ${res.data?.placeholderKeys?.length ?? 0} placeholderë, ${blankCount} fusha bosh.`,
                );
                if (needsMapping && blankCount > 0) {
                  toast.info("Hapni «Mapo fushat» për të lidhur fushat bosh me të dhënat e sistemit.");
                }
                props.onUploaded();
              }
            });
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="tid">Shablloni ekzistues (opsionale)</Label>
            <Input id="tid" name="templateId" placeholder="ID e shabllonit" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="tn">Emri i shabllonit të ri</Label>
            <Input id="tn" name="newTemplateName" placeholder="p.sh. Kontratë AFAT_I_CAKTUAR" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="tc">Kategoria</Label>
            <select id="tc" name="documentCategory" className={selectClass} defaultValue="">
              <option value="">— zgjidhni —</option>
              <option value="CONTRACT">Kontratë</option>
              <option value="LEAVE">Pushim</option>
              <option value="TERMINATION">Ndërprerje</option>
              <option value="WARNING">Vërejtje</option>
              <option value="PAYROLL">Pagë</option>
              <option value="OTHER">Tjetër</option>
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="tck">Lloji kontrate (vetëm për CONTRACT)</Label>
            <select id="tck" name="contractKind" className={selectClass} defaultValue="">
              <option value="">—</option>
              <option value="EMPLOYMENT">Punësim</option>
              <option value="CONTRACTOR_AGREEMENT">Kontraktor</option>
              <option value="AMENDMENT">Ndryshim</option>
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cl">Shënim versioni</Label>
            <Input id="cl" name="changelog" placeholder="Opsionale" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fl">Skedari DOCX</Label>
            <Input id="fl" name="file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={props.pending}>
              Ngarko
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TerminationWorkflowKeyRow(props: { templateId: string; initialKey: string | null }) {
  const canWriteDocuments = useCan("documents.write");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(props.initialKey ?? "");

  function save() {
    startTransition(async () => {
      const res = await updateDocumentTemplateTerminationKeyAction({
        templateId: props.templateId,
        terminationWorkflowKey: value,
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Çelësi i largimit u ruajt.");
        router.refresh();
      }
    });
  }

  const dirty = value !== (props.initialKey ?? "");
  return (
    <div className="mt-0.5 flex items-center gap-1.5 pb-1">
      <span className="text-[11.5px] text-ink-400">Rasti i largimit</span>
      <select
        aria-label="Çelësi i largimit"
        className="h-6 rounded-[5px] border border-line-strong bg-white px-1.5 font-mono text-[11px] text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
        value={value}
        disabled={pending || !canWriteDocuments}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">(pa çelës)</option>
        <option value="LARGIM_VULLNETAR">LARGIM_VULLNETAR</option>
        <option value="PA_PARALAJMERIM">PA_PARALAJMERIM</option>
        <option value="MARREVESHJE_E_DYANSHME">MARREVESHJE_E_DYANSHME</option>
        <option value="NGA_PUNEDHENESI">NGA_PUNEDHENESI</option>
        <option value="MANUAL">MANUAL</option>
      </select>
      {dirty ? (
        <button type="button" className={ROW_BTN} disabled={pending || !canWriteDocuments} onClick={save}>
          Ruaj
        </button>
      ) : null}
    </div>
  );
}
