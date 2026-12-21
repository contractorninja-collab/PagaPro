"use client";

import type { CompanyHolidayCategory } from "@prisma/client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/konfigurime/settings-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { CompanyHolidayDto } from "@/modules/payroll/services/company-holiday-service";
import {
  createCompanyHolidayAction,
  deleteCompanyHolidayAction,
  loadCompanyHolidaysAction,
  seedKosovoOfficialFixedHolidaysAction,
  toggleCompanyHolidayActiveAction,
  updateCompanyHolidayAction,
} from "@/modules/konfigurime/actions/company-holiday-actions";

const CATEGORY_LABELS: Record<CompanyHolidayCategory, string> = {
  KOSOVO_OFFICIAL_FIXED: "Kosovë — festë zyrtare (fikse)",
  KOSOVO_OFFICIAL_MOVABLE: "Kosovë — festë zyrtare (lëvizëse)",
  COMPANY_CUSTOM: "Festë kompanie / kolektive",
};

export function HolidaySettingsPanel({
  defaultYear,
  initialHolidays,
}: {
  defaultYear: number;
  initialHolidays: CompanyHolidayDto[];
}) {
  const [year, setYear] = useState(defaultYear);
  const [holidays, setHolidays] = useState(initialHolidays);
  const [busy, setBusy] = useState(false);
  // Holidays are company.settings — the whole panel is one setting surface.
  const canWriteSettings = useCan("company.settings");
  const locked = busy || !canWriteSettings;

  const [newDate, setNewDate] = useState("");
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<CompanyHolidayCategory>("COMPANY_CUSTOM");

  useEffect(() => {
    setYear(defaultYear);
    setHolidays(initialHolidays);
  }, [defaultYear, initialHolidays]);

  const refresh = useCallback(async (y: number) => {
    setBusy(true);
    try {
      const res = await loadCompanyHolidaysAction(y);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setHolidays(res.holidays);
    } finally {
      setBusy(false);
    }
  }, []);

  const handleSeed = async () => {
    setBusy(true);
    try {
      const res = await seedKosovoOfficialFixedHolidaysAction(year);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`U përditësuan ${res.upserted} festa zyrtare për vitin ${year}.`);
      if (res.movableWithoutDate.length > 0) {
        toast.warning(
          `Pa datë të njohur për ${year} (vendosini me kalendarin te rreshti): ${res.movableWithoutDate.join(", ")}.`,
          { duration: 12000 },
        );
      }
      await refresh(year);
    } finally {
      setBusy(false);
    }
  };

  /** The yearly refresh path for Bajramet/Pashkët: pick the new date straight on the row. */
  const handleDateChange = async (id: string, observedOnIso: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(observedOnIso)) return;
    const res = await updateCompanyHolidayAction({ id, observedOnIso });
    if (!res.ok) {
      toast.error(res.error);
      await refresh(year);
      return;
    }
    toast.success("Data e festës u përditësua.");
    await refresh(year);
  };

  const handleToggle = async (id: string, isActive: boolean) => {
    const res = await toggleCompanyHolidayActiveAction({ id, isActive });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setHolidays((prev) => prev.map((h) => (h.id === id ? { ...h, isActive } : h)));
  };

  const handleDelete = async (id: string) => {
    if (!globalThis.confirm("Fshi këtë festë nga kalendari i kompanisë?")) return;
    const res = await deleteCompanyHolidayAction({ id });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setHolidays((prev) => prev.filter((h) => h.id !== id));
    toast.success("Festa u hoq.");
  };

  const handleAdd = async () => {
    const res = await createCompanyHolidayAction({
      calendarYear: year,
      observedOnIso: newDate,
      name: newName,
      category: newCategory,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Festa u shtua.");
    setNewDate("");
    setNewName("");
    await refresh(year);
  };

  return (
    <Card>
      <CardHeader className="gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Festat publike &amp; ditët e pushimit</CardTitle>
          <CardDescription>
            Konfigurimi vjetor për kompaninë aktive. Payroll-i përjashton automatikisht fundjavat dhe festat{" "}
            <strong className="text-ink-900">aktive</strong> nga norma mujore e orëve të rregullta.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="holiday-year">Viti</Label>
            <Input
              id="holiday-year"
              type="number"
              className="w-28"
              min={2000}
              max={2100}
              value={year}
              disabled={locked}
              onChange={(e) => setYear(Number(e.target.value))}
              onBlur={() => void refresh(year)}
            />
          </div>
          <Button type="button" variant="secondary" disabled={locked} onClick={() => void refresh(year)}>
            Ringarko
          </Button>
          <Button type="button" disabled={locked} onClick={() => void handleSeed()}>
            Importo festat zyrtare (XK)
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Phones: one row per holiday — name and category to read, then the
            date, the on/off switch and delete at thumb size. The five-column
            table from sm up was cut off at the date. */}
        <div className="rounded-lg border border-line sm:hidden">
          {holidays.length === 0 ? (
            <p className="px-3 py-6 text-center text-[14px] text-ink-500">
              Nuk ka festa për {year}. Importoni festat zyrtare ose shtoni një festë të kompanisë.
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {holidays.map((h) => (
                <li key={h.id} className="flex items-start gap-3 px-3 py-2.5">
                  <div className={`min-w-0 flex-1 ${h.isActive ? "" : "opacity-60"}`}>
                    <p className="text-[15px] font-medium text-ink-900">{h.name}</p>
                    <p className="text-[12.5px] text-ink-500">
                      {CATEGORY_LABELS[h.category]}
                      {h.isActive ? "" : " · jo aktive"}
                    </p>
                    <Input
                      type="date"
                      className="mt-1.5 h-10 w-[170px] text-[16px]"
                      value={h.observedOn}
                      disabled={locked}
                      onChange={(e) => {
                        const v = e.target.value;
                        setHolidays((prev) => prev.map((x) => (x.id === h.id ? { ...x, observedOn: v } : x)));
                        void handleDateChange(h.id, v);
                      }}
                      aria-label={`Data e festës ${h.name}`}
                    />
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <div className="flex h-10 items-center">
                      <Switch
                        checked={h.isActive}
                        disabled={locked}
                        onCheckedChange={(v) => void handleToggle(h.id, v)}
                        aria-label={`${h.name} aktive`}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 w-10 p-0 text-tone-danger-fg"
                      disabled={locked}
                      onClick={() => void handleDelete(h.id)}
                      aria-label={`Fshi ${h.name}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="relative hidden overflow-x-auto rounded-lg border border-line sm:block">
          <table className="w-full min-w-[640px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line-soft bg-fill-faint text-left text-[11.5px] font-medium text-ink-500">
                <th className="h-8 px-3">Data</th>
                <th className="h-8 px-3">Emërtimi</th>
                <th className="h-8 px-3">Kategori</th>
                <th className="h-8 px-3">Aktive</th>
                <th className="h-8 px-3 text-right">Veprim</th>
              </tr>
            </thead>
            <tbody>
              {holidays.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-ink-500">
                    Nuk ka rreshta për {year}. Importoni festat zyrtare ose shtoni një festë të personalizuar.
                  </td>
                </tr>
              ) : (
                holidays.map((h) => (
                  <tr key={h.id} className="border-b border-line-soft last:border-0">
                    <td className="whitespace-nowrap px-3 py-1">
                      <Input
                        type="date"
                        className="h-7 w-[150px] font-mono text-[11.5px]"
                        value={h.observedOn}
                        disabled={locked}
                        onChange={(e) => {
                          const v = e.target.value;
                          setHolidays((prev) =>
                            prev.map((x) => (x.id === h.id ? { ...x, observedOn: v } : x)),
                          );
                          void handleDateChange(h.id, v);
                        }}
                        aria-label={`Data e festës ${h.name}`}
                      />
                    </td>
                    <td className="h-[34px] px-3 py-1">{h.name}</td>
                    <td className="h-[34px] px-3 py-1 text-[11.5px] text-ink-500">{CATEGORY_LABELS[h.category]}</td>
                    <td className="h-[34px] px-3 py-1">
                      <Switch
                        checked={h.isActive}
                        disabled={locked}
                        onCheckedChange={(v) => void handleToggle(h.id, v)}
                        aria-label={`Aktive ${h.observedOn}`}
                      />
                    </td>
                    <td className="h-[34px] px-3 py-1 text-right">
                      <Button type="button" variant="ghost" size="sm" disabled={locked} onClick={() => void handleDelete(h.id)}>
                        Fshi
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 rounded-lg border border-line-soft bg-fill-faint p-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 md:col-span-2 lg:col-span-1">
            <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="new-holiday-date">Data (YYYY-MM-DD)</Label>
            <Input
              id="new-holiday-date"
              type="date"
              disabled={locked}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="new-holiday-name">Emërtimi</Label>
            <Input
              id="new-holiday-name"
              disabled={locked}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="p.sh. Bajrami i madh"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11.5px] font-medium text-ink-500" htmlFor="new-holiday-cat">Kategori</Label>
            <select
              id="new-holiday-cat"
              disabled={locked}
              className="flex h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as CompanyHolidayCategory)}
            >
              <option value="KOSOVO_OFFICIAL_MOVABLE">{CATEGORY_LABELS.KOSOVO_OFFICIAL_MOVABLE}</option>
              <option value="COMPANY_CUSTOM">{CATEGORY_LABELS.COMPANY_CUSTOM}</option>
              <option value="KOSOVO_OFFICIAL_FIXED">{CATEGORY_LABELS.KOSOVO_OFFICIAL_FIXED}</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button type="button" className="w-full" disabled={busy || !newDate.trim() || !newName.trim()} onClick={() => void handleAdd()}>
              Shto festë
            </Button>
          </div>
        </div>

        <p className="text-[11.5px] text-ink-500 max-sm:text-[12.5px]">
          Festat <strong className="text-ink-900">jo aktive</strong> mbeten në listë, por nuk llogariten si ditë pushimi në pagë.
          Festat zyrtare fikse të vitit aktual shtohen vetë herën e parë; pastaj mund t&apos;i ndryshoni këtu.
        </p>
      </CardContent>
    </Card>
  );
}
