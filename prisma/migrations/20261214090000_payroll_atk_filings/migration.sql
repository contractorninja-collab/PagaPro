-- CreateTable
CREATE TABLE "payroll_atk_filings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payrollId" TEXT NOT NULL,
    "declaredOn" DATE,
    "declaredReference" TEXT,
    "declaredRecordedAt" TIMESTAMP(3),
    "declaredById" TEXT,
    "paidOn" DATE,
    "paidRecordedAt" TIMESTAMP(3),
    "paidById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_atk_filings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_atk_filings_payrollId_key" ON "payroll_atk_filings"("payrollId");

-- CreateIndex
CREATE INDEX "payroll_atk_filings_companyId_idx" ON "payroll_atk_filings"("companyId");

-- AddForeignKey
ALTER TABLE "payroll_atk_filings" ADD CONSTRAINT "payroll_atk_filings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_atk_filings" ADD CONSTRAINT "payroll_atk_filings_payrollId_fkey" FOREIGN KEY ("payrollId") REFERENCES "payrolls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_atk_filings" ADD CONSTRAINT "payroll_atk_filings_declaredById_fkey" FOREIGN KEY ("declaredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_atk_filings" ADD CONSTRAINT "payroll_atk_filings_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Same baseline as 20261213180909_pagapro_private_rls: every application
-- table has RLS enabled, in every schema.
ALTER TABLE "payroll_atk_filings" ENABLE ROW LEVEL SECURITY;

-- Company isolation (20261213184612_company_isolation) exists only in the
-- production schema. Register the new table there and give the tenant runtime
-- role the same four policies every tenant table has. Isolated preview and
-- local schemas have no pagapro_security schema, so this block is a no-op
-- there instead of failing.
DO $atk_filings$
DECLARE op text;
BEGIN
  IF current_schema() = 'pagapro' AND to_regclass('pagapro_security.tenant_tables') IS NOT NULL THEN
    INSERT INTO pagapro_security.tenant_tables (table_name,kind,company_column,parent_table,parent_column,shared,foreign_keys)
    VALUES ('payroll_atk_filings','tenant','companyId',NULL,NULL,false,
      '[{"table":"companies","column":"companyId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"},{"table":"users","column":"declaredById","target":"id"},{"table":"users","column":"paidById","target":"id"}]'::jsonb);
    GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE pagapro.payroll_atk_filings TO pagapro_tenant_runtime;
    FOREACH op IN ARRAY ARRAY['select','insert','update','delete'] LOOP
      IF op='insert' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.payroll_atk_filings FOR INSERT TO pagapro_tenant_runtime WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(payroll_atk_filings),%L))',op,'payroll_atk_filings',op);
      ELSIF op='update' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.payroll_atk_filings FOR UPDATE TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(payroll_atk_filings),%L)) WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(payroll_atk_filings),%L))',op,'payroll_atk_filings',op,'payroll_atk_filings',op);
      ELSE
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.payroll_atk_filings FOR %s TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(payroll_atk_filings),%L))',op,upper(op),'payroll_atk_filings',op);
      END IF;
    END LOOP;
  END IF;
END
$atk_filings$;
