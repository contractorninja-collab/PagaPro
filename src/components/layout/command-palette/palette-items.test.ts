import { describe, expect, it } from "vitest";
import {
  buildPaletteCommands,
  filterPalette,
  MAX_EMPLOYEE_RESULTS,
  type PaletteAbilities,
  type PaletteEmployee,
} from "./palette-items";

const ALL: PaletteAbilities = {
  employeesWrite: true,
  documentsWrite: true,
  leaveWrite: true,
  payrollPrepare: true,
  companySettings: true,
  timeClockEnabled: true,
};
const NONE: PaletteAbilities = {
  employeesWrite: false,
  documentsWrite: false,
  leaveWrite: false,
  payrollPrepare: false,
  companySettings: false,
  timeClockEnabled: false,
};

function emp(name: string, extra: Partial<PaletteEmployee> = {}): PaletteEmployee {
  return {
    id: name,
    name,
    jobTitle: null,
    departmentName: null,
    statusLabel: null,
    isActive: true,
    isContractor: false,
    ...extra,
  };
}

describe("buildPaletteCommands", () => {
  it("offers actions only to members who may perform them", () => {
    const ids = (a: PaletteAbilities) =>
      buildPaletteCommands(a)
        .filter((c) => c.group === "Veprime")
        .map((c) => c.id);
    expect(ids(ALL)).toEqual(["act-employee", "act-document", "act-payroll", "act-leave-approve"]);
    expect(ids(NONE)).toEqual([]);
    expect(ids({ ...NONE, leaveWrite: true })).toEqual(["act-leave-approve"]);
  });

  it("lists Prezenca only when the time clock is enabled", () => {
    const has = (a: PaletteAbilities) => buildPaletteCommands(a).some((c) => c.href === "/prezenca");
    expect(has(ALL)).toBe(true);
    expect(has(NONE)).toBe(false);
  });
});

describe("filterPalette", () => {
  const commands = buildPaletteCommands(ALL);

  it("shows actions and pages, but no settings or employees, for an empty query", () => {
    const r = filterPalette("  ", commands, [emp("Arben Gashi")]);
    expect(r.employees).toEqual([]);
    expect(r.commands.some((c) => c.group === "Konfigurimet")).toBe(false);
    expect(r.commands[0]?.id).toBe("act-employee");
  });

  it("matches employees without the Albanian accents and ranks name hits first", () => {
    const list = [
      emp("Marta Reçica", { jobTitle: "Arkëtare" }),
      emp("Arben Gashi"),
      emp("Ardit Hoxha", { isActive: false, statusLabel: "I larguar" }),
    ];
    expect(filterPalette("recica", commands, list).employees.map((e) => e.name)).toEqual(["Marta Reçica"]);
    // name hits first (active before former), then a job-title-only hit
    expect(filterPalette("ar", commands, list).employees.map((e) => e.name)).toEqual([
      "Arben Gashi",
      "Ardit Hoxha",
      "Marta Reçica",
    ]);
  });

  it("caps employee results", () => {
    const many = Array.from({ length: 20 }, (_, i) => emp(`Arta ${String(i).padStart(2, "0")}`));
    expect(filterPalette("arta", commands, many).employees).toHaveLength(MAX_EMPLOYEE_RESULTS);
  });

  it("finds commands by keywords the label does not contain", () => {
    const r = filterPalette("leje", commands, []);
    expect(r.commands.map((c) => c.id)).toContain("pg-leave");
    expect(filterPalette("nui", commands, []).commands.map((c) => c.id)).toEqual(["cfg-kompania"]);
  });
});
