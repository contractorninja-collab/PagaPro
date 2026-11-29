/**
 * TEMPORARY one-shot deletion — removed after one deploy.
 * Deletes Driloni Sportswear's 2026-11 payroll, created by mistake (operator-confirmed
 * 2026-11-29). Guarded: does nothing unless the row is exactly the one inspected.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { deleteStorage } = require("./seed-storage.cjs");

const TARGET = {
  id: "cmvy7t9b8000004gqs47ugppp",
  companyId: "cmrt0oa0e000104lda8kkvfbh",
  year: 2026,
  month: 11,
  status: "ARCHIVED",
  updatedAt: "2026-11-01T19:34:24.240Z",
  entries: 13,
  documents: 16,
};

function cs() {
  const raw = process.env.DATABASE_URL ?? process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL ?? null;
  if (!raw) return null;
  if (!process.env.VERCEL) return raw.trim();
  const u = new URL(raw.trim());
  u.searchParams.set("uselibpqcompat", "true");
  return u.toString();
}

async function main() {
  const P = "[payroll-delete]";
  if (process.env.VERCEL_ENV !== "production") return console.log(`${P} not production — skipping`);
  const c = cs();
  if (!c) return console.log(`${P} no DATABASE_URL`);
  const schema = process.env.PAGAPRO_DATABASE_SCHEMA?.trim() || "pagapro";
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: c }, { schema }) });
  try {
    const p = await prisma.payroll.findFirst({ where: { id: TARGET.id, companyId: TARGET.companyId } });
    if (!p) return console.log(`${P} payroll already gone — nothing to do`);
    const entries = await prisma.payrollEntry.count({ where: { payrollId: p.id } });
    const docs = await prisma.payrollGeneratedDocument.findMany({ where: { payrollId: p.id }, select: { storageKey: true } });
    const atk = await prisma.payrollATKExport.count({ where: { payrollId: p.id } });
    const linked = await prisma.termination.count({ where: { finalPayrollId: p.id } });
    const ok =
      p.year === TARGET.year && p.month === TARGET.month && p.status === TARGET.status &&
      p.updatedAt.toISOString() === TARGET.updatedAt && entries === TARGET.entries &&
      docs.length === TARGET.documents && atk === 0 && linked === 0;
    if (!ok) {
      return console.log(`${P} GUARD MISMATCH — not deleting. status=${p.status} updated=${p.updatedAt.toISOString()} entries=${entries} docs=${docs.length} atk=${atk} linked=${linked}`);
    }

    await prisma.$transaction(async (tx) => {
      await tx.payroll.delete({ where: { id: p.id } });
      await tx.auditLog.create({
        data: {
          companyId: p.companyId,
          entityType: "Payroll",
          entityId: p.id,
          action: "DELETE",
          diff: {
            reason: "Payroll 2026-11 created by mistake; deleted on operator request so the month can be redone.",
            year: p.year, month: p.month, statusAtDeletion: p.status,
            entries, documents: docs.length, deletedAt: new Date().toISOString(),
          },
        },
      });
    });
    console.log(`${P} DELETED payroll ${p.id} (2026-11, ${entries} entries, ${docs.length} documents) + audit row`);

    let removed = 0;
    for (const d of docs) if (await deleteStorage(d.storageKey)) removed += 1;
    console.log(`${P} storage: removed ${removed}/${docs.length} document files`);

    const left = await prisma.payroll.count({ where: { companyId: TARGET.companyId, year: 2026, month: 11 } });
    console.log(`${P} verify: 2026-11 payrolls remaining for company = ${left}`);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => console.error("[payroll-delete] FAILED:", e?.message ?? e));
