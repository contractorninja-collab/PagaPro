"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/konfigurime/settings-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  archiveJobTitleAction,
  loadJobTitlesAction,
  restoreJobTitleAction,
  saveJobTitleAction,
} from "@/modules/job-titles/actions/job-title-actions";
import type { JobTitleDto } from "@/modules/job-titles/services/job-title-service";

interface Draft {
  id?: string;
  title: string;
  department: string;
  level: string;
  description: string;
  responsibilities: string;
  requirements: string;
}

const emptyDraft: Draft = {
  title: "",
  department: "",
  level: "",
  description: "",
  responsibilities: "",
  requirements: "",
};

function asDraft(row: JobTitleDto): Draft {
  return {
    id: row.id,
    title: row.title,
    department: row.department ?? "",
    level: row.level ?? "",
    description: row.description,
    responsibilities: row.responsibilities ?? "",
    requirements: row.requirements ?? "",
  };
}

function flattenErrors(raw?: Record<string, string[] | undefined>): Record<string, string> {
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const [key, messages] of Object.entries(raw)) {
    const first = messages?.[0];
    if (first) out[key] = first;
  }
  return out;
}

export function JobTitlesSettingsPanel(props: {
  initialJobTitles: JobTitleDto[];
  /** Department names for the picker, from the company's own list. */
  departments: string[];
}) {
  const { initialJobTitles } = props;
  const [jobTitles, setJobTitles] = useState(initialJobTitles);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  /**
   * `busy` means an operation is in flight; `locked` adds "or this member may
   * not change job titles at all". Job titles are employees.write even though
   * the panel sits inside Konfigurimet — the capability follows what the action
   * requires, not where the UI happens to live.
   */
  const canWrite = useCan("employees.write");
  const locked = busy || !canWrite;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"ALL" | "ACTIVE" | "ARCHIVED">("ALL");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setJobTitles(initialJobTitles);
  }, [initialJobTitles]);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const res = await loadJobTitlesAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setJobTitles(res.jobTitles);
    } finally {
      setBusy(false);
    }
  }, []);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobTitles.filter((row) => {
      if (status !== "ALL" && row.status !== status) return false;
      if (!q) return true;
      return [row.title, row.department, row.level, row.description]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [jobTitles, query, status]);

  /**
   * The company's departments, plus whatever this record already carries.
   * Older job titles were typed by hand and may name a department that has
   * since been renamed or removed — editing such a row must not silently
   * reassign it just because its value is missing from the list.
   */
  const departmentOptions = useMemo(() => {
    const names = [...props.departments];
    const current = draft.department.trim();
    if (current !== "" && !names.includes(current)) names.push(current);
    return names;
  }, [props.departments, draft.department]);

  const patchDraft = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const clearField = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const resetDraft = () => {
    setDraft(emptyDraft);
    setFieldErrors({});
  };

  const handleSave = async () => {
    setBusy(true);
    setFieldErrors({});
    try {
      const res = await saveJobTitleAction({
        id: draft.id,
        title: draft.title,
        department: draft.department || null,
        level: draft.level || null,
        description: draft.description,
        responsibilities: draft.responsibilities || null,
        requirements: draft.requirements || null,
      });
      if (!res.ok) {
        const flat = flattenErrors(res.fieldErrors);
        setFieldErrors(flat);
        toast.error(Object.values(flat)[0] ?? res.error);
        return;
      }
      toast.success(draft.id ? "Pozita u përditësua." : "Pozita u krijua.");
      resetDraft();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async (row: JobTitleDto) => {
    setBusy(true);
    try {
      const res =
        row.status === "ACTIVE"
          ? await archiveJobTitleAction({ id: row.id })
          : await restoreJobTitleAction({ id: row.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(row.status === "ACTIVE" ? "Pozita u arkivua." : "Pozita u rikthye.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  /** Load a row into the form above and bring the form into view: on a phone it sits a screen away. */
  function editRow(row: JobTitleDto) {
    setDraft(asDraft(row));
    requestAnimationFrame(() => {
      const input = document.getElementById("job-title-name");
      input?.scrollIntoView({ behavior: "smooth", block: "center" });
      input?.focus({ preventScroll: true });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pozitat dhe përshkrimet e punës</CardTitle>
        <CardDescription>
          Këto përshkrime përdoren në regjistrimin e punonjësve, profile dhe gjenerimin e kontratave.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(260px,360px),minmax(0,1fr)]">
          <div className="space-y-3 rounded-lg border border-line-soft bg-fill-faint p-3">
            <div className="space-y-1">
              <h3 className="text-[13px] font-semibold text-ink-900">
                {draft.id ? "Ndrysho pozitën" : "Shto pozitë"}
              </h3>
              <p className="text-[11.5px] text-ink-500">
                Përshkrimi ruhet si burim zyrtar për kontrata dhe profil.
              </p>
            </div>

            <div className="grid gap-3">
              <div className="space-y-1.5">
                <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="job-title-name">Titulli</Label>
                <Input
                  id="job-title-name"
                  value={draft.title}
                  onChange={(e) => {
                    clearField("title");
                    patchDraft({ title: e.target.value });
                  }}
                  placeholder="p.sh. Menaxher i shitjes"
                  disabled={locked}
                />
                {fieldErrors.title ? <p className="text-[11.5px] text-tone-danger-fg">{fieldErrors.title}</p> : null}
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="job-title-department">Departamenti</Label>
                {/*
                  A list, not free text: typing "Shitje" here and "Shitjet" on
                  the employee meant two departments that only a human could see
                  were the same. The options come from the departments this
                  company actually has, managed in the panel above.
                */}
                <select
                  id="job-title-department"
                  className="flex h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 disabled:cursor-not-allowed disabled:opacity-60"
                  value={draft.department}
                  onChange={(e) => patchDraft({ department: e.target.value })}
                  disabled={locked || departmentOptions.length === 0}
                >
                  <option value="">Pa departament</option>
                  {departmentOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                {departmentOptions.length === 0 ? (
                  <p className="text-[11.5px] text-ink-500">
                    Shtoni së pari një departament te „Departamentet&rdquo; më lart.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="job-title-description">Përshkrimi i punës</Label>
                <textarea
                  id="job-title-description"
                  className="min-h-[96px] w-full rounded-btn border border-line-strong bg-white px-2.5 py-1.5 text-[13px]"
                  value={draft.description}
                  onChange={(e) => {
                    clearField("description");
                    patchDraft({ description: e.target.value });
                  }}
                  disabled={locked}
                />
                {fieldErrors.description ? <p className="text-[11.5px] text-tone-danger-fg">{fieldErrors.description}</p> : null}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" disabled={locked} onClick={resetDraft}>
                Pastro
              </Button>
              <Button type="button" disabled={locked} onClick={() => void handleSave()}>
                {busy ? "Duke ruajtur..." : "Ruaj pozitën"}
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <Input
                  className="pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Kërko sipas titullit, departamentit ose përshkrimit"
                  disabled={locked}
                />
              </div>
              <select
                className="flex h-8 min-w-[160px] rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900"
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                disabled={locked}
              >
                <option value="ALL">Të gjitha</option>
                <option value="ACTIVE">Aktive</option>
                <option value="ARCHIVED">Arkivuara</option>
              </select>
            </div>

            {/* Phones: one row per position. The five-column table from sm
                up was cut off before the employee count and the actions. */}
            <div className="rounded-lg border border-line sm:hidden">
              {filteredRows.length === 0 ? (
                <p className="px-3 py-6 text-center text-[14px] text-ink-500">Nuk ka pozita për këto filtra.</p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {filteredRows.map((row) => (
                    <li key={row.id} className="flex items-center gap-2 py-2 pl-3 pr-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-medium text-ink-900">
                          {row.title}
                          {row.status === "ACTIVE" ? null : (
                            <span className="ml-1.5 text-[12px] font-normal text-ink-500">· arkivuar</span>
                          )}
                        </p>
                        <p className="truncate text-[12.5px] text-ink-500">
                          {row.employeeCount} punonjës · {row.department ?? "Pa departament"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-10 shrink-0 px-3 text-[14px]"
                        disabled={locked}
                        onClick={() => editRow(row)}
                      >
                        Ndrysho
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-10 w-10 shrink-0 p-0"
                        disabled={locked}
                        aria-label={row.status === "ACTIVE" ? `Arkivo ${row.title}` : `Rikthe ${row.title}`}
                        onClick={() => void handleArchiveToggle(row)}
                      >
                        {row.status === "ACTIVE" ? (
                          <Archive className="h-4 w-4 text-ink-500" aria-hidden />
                        ) : (
                          <RotateCcw className="h-4 w-4 text-ink-500" aria-hidden />
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="relative hidden overflow-x-auto rounded-lg border border-line sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pozita</TableHead>
                    <TableHead>Departamenti</TableHead>
                    <TableHead>Statusi</TableHead>
                    <TableHead>Punonjës</TableHead>
                    <TableHead className="text-right">Veprime</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-[13px] text-ink-500">
                        Nuk ka pozita për këto filtra.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="max-w-[320px]">
                            <p className="font-medium">{row.title}</p>
                            <p className="mt-1 line-clamp-2 text-[11.5px] text-ink-500">{row.description}</p>
                          </div>
                        </TableCell>
                        <TableCell>{row.department ?? "—"}</TableCell>
                        <TableCell>
                          <Badge variant={row.status === "ACTIVE" ? "success" : "secondary"}>
                            {row.status === "ACTIVE" ? "Aktive" : "Arkivuar"}
                          </Badge>
                        </TableCell>
                        <TableCell>{row.employeeCount}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={locked}
                              onClick={() => editRow(row)}
                            >
                              Ndrysho
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={locked}
                              aria-label={row.status === "ACTIVE" ? `Arkivo ${row.title}` : `Rikthe ${row.title}`}
                              onClick={() => void handleArchiveToggle(row)}
                            >
                              {row.status === "ACTIVE" ? (
                                <Archive className="h-3.5 w-3.5 text-ink-400" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5 text-ink-400" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
