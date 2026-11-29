/**
 * TEMPORARY build-time inspection — removed after one deploy. READ-ONLY.
 * What hangs off Driloni's 2026-11 payroll before it is deleted. Counts and statuses only.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

function cs() {
  const raw = process.env.DATABASE_URL ?? process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL ?? null;
  if (!raw) return null;
  if (!process.env.VERCEL) return raw.trim();
  const u = new URL(raw.trim());
  u.searchParams.set("uselibpqcompat", "true");
  return u.toString();
}

async function main() {
  const P = "[payroll-inspect]";
  const c = cs();
  if (!c) return console.log(`${P} no DATABASE_URL`);
  const schema = process.env.PAGAPRO_DATABASE_SCHEMA?.trim() || (process.env.VERCEL ? "pagapro" : "public");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: c }, { schema }) });
  try {
    const companies = await prisma.company.findMany({ where: { legalName: { contains: "Driloni", mode: "insensitive" } }, select: { id: true, legalName: true } });
    console.log(`${P} companies matched=${companies.length} ${companies.map((x) => `${x.id}="${x.legalName}"`).join(" ")}`);
    for (const co of companies) {
      const all = await prisma.payroll.findMany({ where: { companyId: co.id }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 4, select: { year: true, month: true, status: true } });
      console.log(`${P} ${co.id} recent: ${all.map((p) => `${p.year}-${p.month}:${p.status}`).join(" ")}`);
      const p = await prisma.payroll.findFirst({ where: { companyId: co.id, year: 2026, month: 11 } });
      if (!p) { console.log(`${P} ${co.id} no 2026-11 payroll`); continue; }
      const id = p.id;
      const [entries, incl, corr, snaps, gen, atk, arts, terms] = await Promise.all([
        prisma.payrollEntry.groupBy({ by: ["status"], where: { payrollId: id }, _count: true }),
        prisma.payrollIncludedEmployee.count({ where: { payrollId: id } }),
        prisma.payrollCorrection.count({ where: { payrollId: id } }),
        prisma.payrollSnapshot.count({ where: { payrollId: id } }),
        prisma.payrollGeneratedDocument.count({ where: { payrollId: id } }),
        prisma.payrollATKExport.count({ where: { payrollId: id } }),
        prisma.documentGenerationArtifact.count({ where: { payrollId: id } }),
        prisma.termination.findMany({ where: { finalPayrollId: id }, select: { id: true, status: true } }),
      ]);
      console.log(`${P} PAYROLL id=${id} status=${p.status} created=${p.createdAt.toISOString()} updated=${p.updatedAt.toISOString()} validated=${p.validatedAt?.toISOString() ?? "-"} reviewed=${p.reviewedAt?.toISOString() ?? "-"} approved=${p.approvedAt?.toISOString() ?? "-"} locked=${p.lockedAt?.toISOString() ?? "-"} archived=${p.archivedAt?.toISOString() ?? "-"}`);
      console.log(`${P}  entries=${JSON.stringify(entries.map((e) => [e.status, e._count]))} included=${incl} corrections=${corr} snapshots=${snaps} payrollDocs=${gen} atkExports=${atk} docArtifacts=${arts} terminationsLinked=${JSON.stringify(terms)}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => console.error("[payroll-inspect] FAILED:", e?.message ?? e));
