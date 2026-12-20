-- CreateTable
CREATE TABLE "daily_task_states" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "taskKey" VARCHAR(200) NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "snoozedUntil" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "dismissReason" VARCHAR(300),
    "dismissedById" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_task_states_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_task_states_companyId_resolvedAt_idx" ON "daily_task_states"("companyId", "resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "daily_task_states_companyId_taskKey_key" ON "daily_task_states"("companyId", "taskKey");

-- AddForeignKey
ALTER TABLE "daily_task_states" ADD CONSTRAINT "daily_task_states_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_task_states" ADD CONSTRAINT "daily_task_states_dismissedById_fkey" FOREIGN KEY ("dismissedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_task_states" ADD CONSTRAINT "daily_task_states_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Same baseline as 20261213180909_pagapro_private_rls: every application
-- table has RLS enabled, in every schema.
ALTER TABLE "daily_task_states" ENABLE ROW LEVEL SECURITY;

-- Company isolation exists only in the production schema (see
-- 20261214090000_payroll_atk_filings). No-op in local and preview schemas.
DO $daily_tasks$
DECLARE op text;
BEGIN
  IF current_schema() = 'pagapro' AND to_regclass('pagapro_security.tenant_tables') IS NOT NULL THEN
    INSERT INTO pagapro_security.tenant_tables (table_name,kind,company_column,parent_table,parent_column,shared,foreign_keys)
    VALUES ('daily_task_states','tenant','companyId',NULL,NULL,false,
      '[{"table":"companies","column":"companyId","target":"id"},{"table":"users","column":"dismissedById","target":"id"},{"table":"users","column":"updatedById","target":"id"}]'::jsonb);
    GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE pagapro.daily_task_states TO pagapro_tenant_runtime;
    FOREACH op IN ARRAY ARRAY['select','insert','update','delete'] LOOP
      IF op='insert' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.daily_task_states FOR INSERT TO pagapro_tenant_runtime WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(daily_task_states),%L))',op,'daily_task_states',op);
      ELSIF op='update' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.daily_task_states FOR UPDATE TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(daily_task_states),%L)) WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(daily_task_states),%L))',op,'daily_task_states',op,'daily_task_states',op);
      ELSE
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.daily_task_states FOR %s TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(daily_task_states),%L))',op,upper(op),'daily_task_states',op);
      END IF;
    END LOOP;
  END IF;
END
$daily_tasks$;
