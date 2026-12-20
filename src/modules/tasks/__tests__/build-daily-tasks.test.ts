import { describe, expect, it } from "vitest";
import {
  applyTaskStates,
  buildDailyTasks,
  countDoneToday,
  probationEndIso,
  sectionFor,
  type BuildDailyTasksInput,
} from "../rules/build-daily-tasks";
import type { TaskSignals, TaskStateRow } from "../types";

const TODAY = new Date(Date.UTC(2026, 11, 20, 9, 0)); // 20 Dhjetor 2026

const NO_SIGNALS: TaskSignals = {
  noContract: [],
  missingIban: [],
  salaryPending: [],
  missingIdentity: [],
  missingMedical: [],
  probationEnding: [],
  atkUnpaid: [],
};

function input(over: Partial<BuildDailyTasksInput> = {}): BuildDailyTasksInput {
  return {
    today: TODAY,
    alerts: [],
    contractExpiries: [],
    leavePending: [],
    pendingLeaveTotal: 0,
    expiringContractsTotal: 0,
    atk: null,
    signals: NO_SIGNALS,
    ...over,
  };
}

function state(taskKey: string, over: Partial<TaskStateRow> = {}): TaskStateRow {
  return {
    taskKey,
    firstSeenAt: new Date(Date.UTC(2026, 11, 1)),
    resolvedAt: null,
    snoozedUntil: null,
    dismissedAt: null,
    ...over,
  };
}

describe("sectionFor", () => {
  it("puts overdue, due today and critical in Sot", () => {
    expect(sectionFor(-2, "info")).toBe("today");
    expect(sectionFor(0, "info")).toBe("today");
    expect(sectionFor(30, "critical")).toBe("today");
  });
  it("puts the next 7 days in Këtë javë and the rest later", () => {
    expect(sectionFor(1, "info")).toBe("week");
    expect(sectionFor(7, "warning")).toBe("week");
    expect(sectionFor(8, "warning")).toBe("later");
  });
  it("falls back on severity when there is no date", () => {
    expect(sectionFor(null, "warning")).toBe("week");
    expect(sectionFor(null, "info")).toBe("later");
  });
});

describe("buildDailyTasks", () => {
  it("returns nothing for a clean company", () => {
    expect(buildDailyTasks(input())).toEqual([]);
  });

  it("keys a payroll reminder on its period and due at month end", () => {
    const [t] = buildDailyTasks(
      input({
        alerts: [{ id: "payroll-upcoming", severity: "warning", title: "Pagat për Dhjetor 2026 duhen paguar" }],
      }),
    );
    expect(t).toMatchObject({
      key: "payroll:2026-12:create",
      kind: "payroll",
      dueIso: "2026-12-31",
      section: "later",
      dismissible: false,
    });
  });

  it("keys last month's missing payroll on last month, due today", () => {
    const [t] = buildDailyTasks(
      input({
        alerts: [{ id: "payroll-previous-missing", severity: "critical", title: "Pagat për Nëntor 2026 duhen paguar" }],
      }),
    );
    expect(t).toMatchObject({ key: "payroll:2026-11:create", dueIso: "2026-12-20", section: "today" });
  });

  it("drops the 'payroll locked' all-clear: it is not a task", () => {
    const tasks = buildDailyTasks(
      input({ alerts: [{ id: "payroll-locked-ok", severity: "info", title: "Pagë e kyçur" }] }),
    );
    expect(tasks).toEqual([]);
  });

  it("drops the leave aggregate when every request is listed, keeps it when capped", () => {
    const leave = {
      id: "lr1",
      employeeId: "e1",
      employeeName: "Arta Krasniqi",
      type: "PUSHIM_VJETOR",
      status: "PENDING",
      startDateIso: "2026-12-21",
      endDateIso: "2026-12-24",
    } as BuildDailyTasksInput["leavePending"][number];
    const backlog = { id: "leave-backlog", severity: "info" as const, title: "2 kërkesa", href: "#leave-requests" };

    const full = buildDailyTasks(input({ alerts: [backlog], leavePending: [leave], pendingLeaveTotal: 1 }));
    expect(full.map((t) => t.key)).toEqual(["leave:lr1"]);
    expect(full[0]).toMatchObject({ section: "today", dueIso: "2026-12-21", leaveId: "lr1" });

    const capped = buildDailyTasks(input({ alerts: [backlog], leavePending: [leave], pendingLeaveTotal: 9 }));
    const aggregate = capped.find((t) => t.key === "alert:leave-backlog");
    expect(aggregate?.href).toBe("/pushimet");
  });

  it("makes the unpaid ATK period a critical task near the 15th", () => {
    const [t] = buildDailyTasks(
      input({
        today: new Date(Date.UTC(2026, 11, 13)),
        signals: {
          ...NO_SIGNALS,
          atkUnpaid: [{ year: 2026, month: 11, payrollId: "p11", dueIso: "2026-12-15" }],
        },
      }),
    );
    expect(t).toMatchObject({
      key: "atk-pay:2026-11",
      title: "Paguani tatimin dhe kontributet për Nëntor 2026",
      severity: "critical",
      section: "today",
      href: "/pagat/atk?viti=2026",
    });
  });

  it("puts the amount owed and the inline payment dialog on the ATK payment task", () => {
    const [t] = buildDailyTasks(
      input({
        todayIso: "2026-12-20",
        signals: {
          ...NO_SIGNALS,
          atkUnpaid: [
            { year: 2026, month: 11, payrollId: "p11", dueIso: "2026-12-15", pit: "744.90", pension: "1242.00" },
          ],
        },
      }),
    );
    expect(t?.amountLine).toBe(
      "Për t'u paguar: 1986,90\u00a0€ (tatimi 744,90\u00a0€ + trusti 1242,00\u00a0€)",
    );
    expect(t?.atkFiling).toEqual({
      mode: "pay",
      payrollId: "p11",
      monthLabel: "Nëntor 2026",
      minDate: "2026-11-01",
      todayIso: "2026-12-20",
    });
  });

  it("offers the declare dialog on the ATK declaration task only when the month has a payroll", () => {
    const atk = (payrollId: string | null) => ({
      focus: { year: 2026, month: 11, dueIso: "2026-12-15T00:00:00.000Z", payrollId, overdue: true },
      title: "t",
      detail: "d",
      severity: "critical" as const,
      href: "/pagat",
    });
    const [withPayroll] = buildDailyTasks(input({ todayIso: "2026-12-20", atk: atk("p11") }));
    expect(withPayroll?.atkFiling?.mode).toBe("declare");
    const [without] = buildDailyTasks(input({ todayIso: "2026-12-20", atk: atk(null) }));
    expect(without?.atkFiling).toBeUndefined();
  });

  it("says an unpaid ATK period is late after the 15th", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          atkUnpaid: [{ year: 2026, month: 11, payrollId: "p11", dueIso: "2026-12-15" }],
        },
      }),
    );
    expect(t?.detail).toBe(
      "Deklarata është dorëzuar, por pagesa nuk është shënuar. Afati ishte 15 Dhjetor.",
    );
  });

  it("gives each ending contract a key that changes when it is renewed", () => {
    const [t] = buildDailyTasks(
      input({
        contractExpiries: [
          {
            employeeId: "e2",
            employeeName: "Blerim Rexhepi",
            jobTitle: "Shitës",
            contractTerm: "FIXED_TERM",
            endDateIso: "2026-12-25",
            daysRemaining: 5,
            urgency: "7",
          },
        ],
        expiringContractsTotal: 1,
      }),
    );
    expect(t).toMatchObject({
      key: "contract:e2:2026-12-25",
      title: "Kontrata e Blerim Rexhepi skadon më 25 Dhjetor",
      severity: "critical",
      section: "today",
      dismissible: true,
    });
  });

  it("groups employees without IBAN into one task with a checklist", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          missingIban: [
            { employeeId: "a", name: "Ardit Hoxha" },
            { employeeId: "b", name: "Besa Gashi" },
          ],
        },
      }),
    );
    expect(t).toMatchObject({
      key: "iban-missing",
      title: "2 punonjës pa IBAN",
      section: "week",
      minutes: 4,
      href: "/punonjesit",
      dismissible: false,
    });
    expect(t?.items?.map((i) => i.href)).toEqual(["/punonjesit/a", "/punonjesit/b"]);
  });

  it("names the one employee when only one has no contract", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          noContract: [{ employeeId: "a", name: "Ardit Hoxha", hireDateIso: "2026-12-01" }],
        },
      }),
    );
    expect(t).toMatchObject({
      key: "no-contract",
      title: "Ardit Hoxha nuk ka kontratë pune",
      href: "/dokumentet?category=CONTRACT#dokument-i-ri",
    });
    expect(t?.items?.[0]?.hint).toBe("Punësuar më 1 Dhjetor");
  });

  it("links each employee without an ID straight to the upload, with the type chosen", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          missingIdentity: [
            { employeeId: "a", name: "Ardit Hoxha", status: "todo" },
            { employeeId: "b", name: "Besa Gashi", status: "todo" },
          ],
        },
      }),
    );
    expect(t).toMatchObject({
      key: "id-missing",
      title: "2 punonjës pa letërnjoftim në dosje",
      section: "week",
      dismissible: false,
    });
    expect(t?.items?.map((i) => i.href)).toEqual([
      "/punonjesit/a?ngarko=ID_CARD",
      "/punonjesit/b?ngarko=ID_CARD",
    ]);
  });

  it("keeps uploaded people on the list as in progress until they are ticked off", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          missingIdentity: [
            { employeeId: "a", name: "Ardit Hoxha", status: "in-progress" },
            { employeeId: "b", name: "Besa Gashi", status: "todo" },
            { employeeId: "c", name: "Dua Berisha", status: "todo" },
          ],
        },
      }),
    );
    expect(t?.title).toBe("2 punonjës pa letërnjoftim në dosje");
    expect(t?.detail.startsWith("1 e ngarkuar pret konfirmimin «Kryer».")).toBe(true);
    expect(t?.items?.map((i) => [i.itemKey, i.status, i.uploadType])).toEqual([
      ["id-missing:item:a", "in-progress", "ID_CARD"],
      ["id-missing:item:b", "todo", "ID_CARD"],
      ["id-missing:item:c", "todo", "ID_CARD"],
    ]);
  });

  it("says what is waiting when every upload is in but not confirmed", () => {
    const [t] = buildDailyTasks(
      input({
        signals: {
          ...NO_SIGNALS,
          missingIdentity: [
            { employeeId: "a", name: "Ardit Hoxha", status: "in-progress" },
            { employeeId: "b", name: "Besa Gashi", status: "in-progress" },
          ],
        },
      }),
    );
    expect(t?.title).toBe("2 letërnjoftime presin konfirmimin");
  });

  it("names the one employee without a medical certificate", () => {
    const [t] = buildDailyTasks(
      input({ signals: { ...NO_SIGNALS, missingMedical: [{ employeeId: "a", name: "Ardit Hoxha", status: "todo" }] } }),
    );
    expect(t).toMatchObject({
      key: "medical-missing",
      title: "Ardit Hoxha nuk ka vërtetim mjekësor",
      href: "/punonjesit/a?ngarko=MEDICAL_CERTIFICATE",
    });
  });

  it("moves missing salaries to Sot and critical in the last 3 days of the month", () => {
    const signals = { ...NO_SIGNALS, salaryPending: [{ employeeId: "a", name: "Ardit Hoxha" }] };
    expect(buildDailyTasks(input({ signals }))[0]).toMatchObject({ section: "week", severity: "warning" });
    expect(
      buildDailyTasks(input({ signals, today: new Date(Date.UTC(2026, 11, 28)) }))[0],
    ).toMatchObject({ section: "today", severity: "critical", dueIso: "2026-12-31" });
  });

  it("shows a probation end from 14 days before to 7 days after", () => {
    const probation = (endIso: string) =>
      buildDailyTasks(
        input({ signals: { ...NO_SIGNALS, probationEnding: [{ employeeId: "p", name: "Dua Berisha", endIso }] } }),
      );
    expect(probation("2027-01-04")).toHaveLength(0); // 15 days ahead
    expect(probation("2027-01-03")[0]).toMatchObject({
      key: "probation:p:2027-01-03",
      title: "Prova e Dua Berisha mbaron më 3 Janar",
      section: "later",
    });
    expect(probation("2026-12-21")[0]?.title).toBe("Prova e Dua Berisha mbaron nesër");
    expect(probation("2026-12-13")[0]).toMatchObject({
      title: "Prova e Dua Berisha ka mbaruar",
      section: "today",
    });
    expect(probation("2026-12-12")).toHaveLength(0); // 8 days after
  });

  it("sorts by section, then severity, then due date", () => {
    const tasks = buildDailyTasks(
      input({
        alerts: [
          { id: "payroll-upcoming", severity: "info", title: "Pagat" },
          { id: "documents-missing-flag", severity: "warning", title: "Dokumente" },
          { id: "below-minimum-salary", severity: "critical", title: "Minimale" },
        ],
      }),
    );
    expect(tasks.map((t) => t.key)).toEqual([
      "alert:below-minimum-salary",
      "alert:documents-missing-flag",
      "payroll:2026-12:create",
    ]);
  });
});

describe("applyTaskStates", () => {
  const tasks = buildDailyTasks(
    input({
      alerts: [
        { id: "a1", severity: "warning", title: "A" },
        { id: "a2", severity: "warning", title: "B" },
        { id: "a3", severity: "warning", title: "C" },
      ],
    }),
  );

  it("hides snoozed tasks until their time and dismissed ones while they last", () => {
    const { visible, snoozedCount } = applyTaskStates(
      tasks,
      [
        state("alert:a1", { snoozedUntil: new Date(Date.UTC(2026, 11, 21)) }),
        state("alert:a2", { dismissedAt: new Date(Date.UTC(2026, 11, 20, 8)) }),
      ],
      TODAY,
    );
    expect(visible.map((t) => t.key)).toEqual(["alert:a3"]);
    expect(snoozedCount).toBe(1);
  });

  it("brings a snoozed task back once the snooze has passed", () => {
    const { visible } = applyTaskStates(
      tasks,
      [state("alert:a1", { snoozedUntil: new Date(Date.UTC(2026, 11, 20)) })],
      TODAY,
    );
    expect(visible).toHaveLength(3);
  });
});

describe("countDoneToday", () => {
  it("counts today's fixes and dismissals, not yesterday's", () => {
    const today = new Date(Date.UTC(2026, 11, 20, 7));
    const yesterday = new Date(Date.UTC(2026, 11, 19, 22));
    expect(
      countDoneToday(
        [
          state("fixed", { resolvedAt: today }),
          state("dismissed", { dismissedAt: today }),
          state("old", { resolvedAt: yesterday }),
          state("dismissed-earlier-gone-today", { dismissedAt: yesterday, resolvedAt: today }),
          state("open"),
        ],
        TODAY,
      ),
    ).toBe(2);
  });
});

describe("probationEndIso", () => {
  it("adds whole months, clamping to the month's last day", () => {
    expect(probationEndIso("2026-06-15", 6)).toBe("2026-12-15");
    expect(probationEndIso("2026-08-31", 6)).toBe("2027-02-28");
    expect(probationEndIso("2026-11-30", 3)).toBe("2027-02-28");
  });
});

describe("upload subtask keys", () => {
  it("round-trips the employee id and rejects other keys", async () => {
    const { parseUploadSubtaskKey, subtaskKey } = await import("../rules/subtasks");
    expect(parseUploadSubtaskKey(subtaskKey("id-missing", "cmx1"))).toEqual({ group: "id-missing", employeeId: "cmx1" });
    expect(parseUploadSubtaskKey("medical-missing:item:e9")).toEqual({ group: "medical-missing", employeeId: "e9" });
    expect(parseUploadSubtaskKey("iban-missing:item:e9")).toBeNull();
    expect(parseUploadSubtaskKey("id-missing:item:")).toBeNull();
    expect(parseUploadSubtaskKey("alert:x")).toBeNull();
  });
});
