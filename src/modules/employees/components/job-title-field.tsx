"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { JobTitleOptionDto } from "@/modules/employees/types";
import { saveJobTitleAction } from "@/modules/job-titles/actions/job-title-actions";

const NEW = "__new__";

const SELECT =
  "flex h-8 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 transition-colors focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25";

/**
 * Pick a position, or create one right here.
 *
 * Pozita is required, and a new company has none: the form used to stop at
 * "Së pari krijoni pozita te Konfigurimet". Now the missing position is created
 * where it is missing. It asks for the duties too, because they print in the
 * employment contract and a contract cannot be issued without them. The new
 * position is saved company-wide, so Konfigurimet > Pozitat shows it as well.
 */
export function JobTitleField(props: {
  /** Positions offered — the form's list, plus any created here. */
  options: JobTitleOptionDto[];
  value: string;
  onChange: (id: string, title: string) => void;
  onCreated: (created: JobTitleOptionDto) => void;
  /** Department name of the employee, stored on the position for context. */
  departmentName?: string | null;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const { options, value, onChange, onCreated, departmentName, disabled, invalid } = props;
  const active = options.filter((o) => o.status === "ACTIVE");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<{ title?: string; description?: string }>({});
  const [pending, setPending] = useState(false);

  // With nothing to pick, the only useful thing to show is the creation form.
  const showCreate = creating || active.length === 0;
  const selected = options.find((o) => o.id === value) ?? null;

  async function create() {
    const next = {
      title: title.trim() ? undefined : "Shkruani titullin e pozitës.",
      description: description.trim() ? undefined : "Shkruani detyrat — printohen në kontratë.",
    };
    setErrors(next);
    if (next.title || next.description) return;

    setPending(true);
    try {
      const res = await saveJobTitleAction({
        title: title.trim(),
        description: description.trim(),
        department: departmentName ?? null,
      });
      if (!res.ok) {
        const fe = "fieldErrors" in res ? res.fieldErrors : undefined;
        setErrors({ title: fe?.title?.[0] ?? res.error, description: fe?.description?.[0] });
        return;
      }
      const created: JobTitleOptionDto = {
        id: res.id,
        title: title.trim(),
        department: departmentName ?? null,
        level: null,
        description: description.trim(),
        responsibilities: null,
        requirements: null,
        status: "ACTIVE",
      };
      onCreated(created);
      onChange(created.id, created.title);
      setCreating(false);
      setTitle("");
      setDescription("");
      toast.success(`Pozita «${created.title}» u krijua dhe u zgjodh.`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      {active.length > 0 ? (
        <select
          aria-label="Pozita"
          className={cn(SELECT, invalid && !showCreate && "border-destructive ring-1 ring-destructive/35")}
          value={showCreate ? NEW : value}
          onChange={(e) => {
            if (e.target.value === NEW) {
              setCreating(true);
              return;
            }
            setCreating(false);
            const pick = options.find((o) => o.id === e.target.value);
            onChange(e.target.value, pick?.title ?? "");
          }}
          disabled={disabled}
        >
          <option value="">Zgjidh pozitën</option>
          {options.map((o) => (
            <option key={o.id} value={o.id} disabled={o.status !== "ACTIVE"}>
              {o.title}
              {o.department ? ` · ${o.department}` : ""}
              {o.status !== "ACTIVE" ? " (arkivuar)" : ""}
            </option>
          ))}
          <option value={NEW}>+ Krijo pozitë të re…</option>
        </select>
      ) : null}

      {showCreate ? (
        <div
          className={cn(
            "space-y-3 rounded-btn border border-line bg-tone-info-bg p-3",
            invalid ? "border-destructive" : "border-brand-blue/25",
          )}
        >
          <p className="text-[12.5px] font-semibold text-ink-700">
            {active.length === 0 ? "Kompania nuk ka ende pozita. Krijoni të parën këtu." : "Pozitë e re"}
          </p>
          <label className="grid gap-1 text-[12.5px] font-medium text-ink-700">
            Titulli
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="p.sh. Shitëse"
              disabled={disabled || pending}
              aria-invalid={Boolean(errors.title) || undefined}
              className={cn("bg-white", errors.title && "border-destructive")}
            />
            {errors.title ? <span className="text-[12px] text-destructive">{errors.title}</span> : null}
          </label>
          <label className="grid gap-1 text-[12.5px] font-medium text-ink-700">
            Detyrat e punës
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="p.sh. Shitja dhe këshillimi i klientëve, arka, rregullimi i rafteve."
              disabled={disabled || pending}
              aria-invalid={Boolean(errors.description) || undefined}
              className={cn(
                "w-full rounded-btn border border-line-strong bg-white px-2 py-1.5 text-[13px]",
                errors.description && "border-destructive",
              )}
            />
            {errors.description ? (
              <span className="text-[12px] text-destructive">{errors.description}</span>
            ) : (
              <span className="text-[11.5px] font-normal text-ink-500">
                Printohen në kontratën e punës. Ruhet për të gjithë kompaninë, te Konfigurimet &gt; Pozitat.
              </span>
            )}
          </label>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => void create()} disabled={disabled || pending}>
              {pending ? "Duke krijuar…" : "Krijo pozitën"}
            </Button>
            {active.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setCreating(false);
                  setErrors({});
                }}
              >
                Anulo
              </Button>
            ) : null}
          </div>
        </div>
      ) : selected?.description ? (
        <p className="line-clamp-3 text-xs text-muted-foreground">{selected.description}</p>
      ) : null}
    </div>
  );
}
