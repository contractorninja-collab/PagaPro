-- Staged rollout: existing runtime role remains unchanged until verification.
CREATE ROLE pagapro_tenant_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA pagapro_security;
REVOKE ALL ON SCHEMA pagapro_security FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE pagapro_security.context_key (id boolean PRIMARY KEY DEFAULT true CHECK (id), secret bytea NOT NULL CHECK (octet_length(secret)=32));
CREATE TABLE pagapro_security.tenant_tables (
  table_name text PRIMARY KEY,
  kind text NOT NULL,
  company_column text,
  parent_table text,
  parent_column text,
  shared boolean NOT NULL DEFAULT false,
  foreign_keys jsonb NOT NULL DEFAULT '[]'
);
-- TABLE_MAP is generated from the versioned application's database catalog.
INSERT INTO pagapro_security.tenant_tables (table_name,kind,company_column,parent_table,parent_column,shared,foreign_keys) VALUES
('company_settings','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('departments','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('job_titles','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('employee_employment_history','tenant','companyId',NULL,NULL,false,'[{"table":"departments","column":"departmentId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('employee_bank_accounts','indirect',NULL,'employees','employeeId',false,'[{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('payroll_included_employees','indirect',NULL,'payrolls','payrollId',false,'[{"table":"employees","column":"employeeId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"}]'::jsonb),
('payroll_corrections','tenant','companyId',NULL,NULL,false,'[{"table":"payrolls","column":"payrollId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"users","column":"createdByUserId","target":"id"}]'::jsonb),
('company_holidays','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('payroll_adjustments','indirect',NULL,'payroll_entries','payrollEntryId',false,'[{"table":"payroll_entries","column":"payrollEntryId","target":"id"}]'::jsonb),
('payroll_snapshots','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"capturedByUserId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"}]'::jsonb),
('document_templates','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('document_template_versions','indirect',NULL,'document_templates','templateId',false,'[{"table":"document_templates","column":"templateId","target":"id"},{"table":"users","column":"uploadedByUserId","target":"id"}]'::jsonb),
('contracts','tenant','companyId',NULL,NULL,false,'[{"table":"document_template_versions","column":"documentTemplateVersionId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"document_templates","column":"documentTemplateId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('leave_balances','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('placeholder_registry','global',NULL,NULL,NULL,false,'[]'::jsonb),
('leave_documents','indirect',NULL,'leave_requests','leaveRequestId',false,'[{"table":"document_generation_artifacts","column":"generatedDocumentId","target":"id"},{"table":"leave_requests","column":"leaveRequestId","target":"id"}]'::jsonb),
('disciplinary_warnings','tenant','companyId',NULL,NULL,false,'[{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('leave_requests','tenant','companyId',NULL,NULL,false,'[{"table":"user_company_memberships","column":"decidedByMembershipId","target":"id"},{"table":"users","column":"createdByUserId","target":"id"},{"table":"leave_requests","column":"interruptedByLeaveRequestId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('report_definitions','tenant','companyId',NULL,NULL,true,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('report_jobs','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"report_definitions","column":"definitionId","target":"id"}]'::jsonb),
('generated_reports','tenant','company_id',NULL,NULL,false,'[{"table":"companies","column":"company_id","target":"id"},{"table":"users","column":"generated_by","target":"id"}]'::jsonb),
('company_configurations','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('sessions','sessions',NULL,NULL,NULL,false,'[{"table":"users","column":"userId","target":"id"}]'::jsonb),
('employee_salary_changes','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"changedById","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('time_clock_devices','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"createdById","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('company_brand_groups','brands',NULL,NULL,NULL,false,'[]'::jsonb),
('billing_plans','global',NULL,NULL,NULL,false,'[]'::jsonb),
('employee_documents','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"uploadedByUserId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"employee_documents","column":"supersedesId","target":"id"}]'::jsonb),
('pit_brackets','indirect',NULL,'payroll_parameter_sets','parameterSetId',false,'[{"table":"payroll_parameter_sets","column":"parameterSetId","target":"id"}]'::jsonb),
('time_clock_punches','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"createdById","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"users","column":"voidedById","target":"id"},{"table":"time_clock_devices","column":"deviceId","target":"id"}]'::jsonb),
('contractor_payroll_periods','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"createdById","target":"id"},{"table":"users","column":"lockedById","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('companies','company',NULL,NULL,NULL,false,'[{"table":"company_brand_groups","column":"brandGroupId","target":"id"},{"table":"billing_plans","column":"billingPlanId","target":"id"}]'::jsonb),
('login_attempts','login_attempts',NULL,NULL,NULL,false,'[]'::jsonb),
('document_timeline_events','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"document_generation_artifacts","column":"generatedDocumentId","target":"id"},{"table":"users","column":"createdByUserId","target":"id"}]'::jsonb),
('user_company_memberships','membership','companyId',NULL,NULL,false,'[{"table":"users","column":"userId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('employment_periods','tenant','companyId',NULL,NULL,false,'[{"table":"terminations","column":"terminationId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('employee_emergency_contacts','indirect',NULL,'employees','employeeId',false,'[{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('payroll_parameter_sets','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('payroll_generated_documents','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"generatedByUserId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('payroll_atk_exports','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"users","column":"generatedByUserId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"}]'::jsonb),
('document_generation_artifacts','tenant','companyId',NULL,NULL,false,'[{"table":"document_templates","column":"documentTemplateId","target":"id"},{"table":"document_template_versions","column":"templateVersionId","target":"id"},{"table":"document_generation_artifacts","column":"supersedesArtifactId","target":"id"},{"table":"users","column":"createdByUserId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"payrolls","column":"payrollId","target":"id"}]'::jsonb),
('report_export_logs','tenant','company_id',NULL,NULL,false,'[{"table":"users","column":"performed_by","target":"id"},{"table":"generated_reports","column":"generated_report_id","target":"id"},{"table":"companies","column":"company_id","target":"id"}]'::jsonb),
('employee_timeline_events','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"user_company_memberships","column":"actorMembershipId","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"users","column":"actorUserId","target":"id"}]'::jsonb),
('notification_outbox','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"targetUserId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('leave_policy_parameter_sets','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('leave_accrual_ledger','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('notification_preferences','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"users","column":"userId","target":"id"}]'::jsonb),
('authorized_representatives','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('users','users',NULL,NULL,NULL,false,'[]'::jsonb),
('payroll_settings','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('payroll_entries','indirect',NULL,'payrolls','payrollId',false,'[{"table":"payrolls","column":"payrollId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('domain_activities','tenant','companyId',NULL,NULL,false,'[{"table":"companies","column":"companyId","target":"id"},{"table":"users","column":"actorUserId","target":"id"}]'::jsonb),
('terminations','tenant','companyId',NULL,NULL,false,'[{"table":"document_generation_artifacts","column":"generatedDocumentId","target":"id"},{"table":"users","column":"approvedById","target":"id"},{"table":"users","column":"createdById","target":"id"},{"table":"employees","column":"employeeId","target":"id"},{"table":"payrolls","column":"finalPayrollId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('audit_logs','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"actorUserId","target":"id"}]'::jsonb),
('_prisma_migrations','migrations',NULL,NULL,NULL,false,'[]'::jsonb),
('payrolls','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"createdById","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"payroll_parameter_sets","column":"parameterSetId","target":"id"},{"table":"users","column":"lockedById","target":"id"},{"table":"users","column":"reviewedById","target":"id"},{"table":"users","column":"approvedById","target":"id"},{"table":"users","column":"archivedById","target":"id"}]'::jsonb),
('employee_contract_annexes','tenant','companyId',NULL,NULL,false,'[{"table":"users","column":"createdById","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"employees","column":"employeeId","target":"id"}]'::jsonb),
('employees','tenant','companyId',NULL,NULL,false,'[{"table":"job_titles","column":"jobTitleId","target":"id"},{"table":"users","column":"userId","target":"id"},{"table":"companies","column":"companyId","target":"id"},{"table":"departments","column":"departmentId","target":"id"}]'::jsonb),
('time_clock_days','tenant','companyId',NULL,NULL,false,'[{"table":"employees","column":"employeeId","target":"id"},{"table":"companies","column":"companyId","target":"id"}]'::jsonb),
('contractor_payroll_entries','indirect',NULL,'contractor_payroll_periods','periodId',false,'[{"table":"employees","column":"employeeId","target":"id"},{"table":"contractor_payroll_periods","column":"periodId","target":"id"}]'::jsonb);

CREATE FUNCTION pagapro_security.claims() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE payload text; signature text; expected text; result jsonb;
BEGIN
  payload := current_setting('pagapro.context',true);
  signature := current_setting('pagapro.signature',true);
  IF payload IS NULL OR payload='' OR signature IS NULL OR length(signature)<>64 THEN RETURN '{}'::jsonb; END IF;
  SELECT encode(extensions.hmac(convert_to(payload,'UTF8'),k.secret,'sha256'),'hex') INTO expected FROM pagapro_security.context_key k WHERE id;
  IF expected IS NULL OR expected<>signature THEN RETURN '{}'::jsonb; END IF;
  result := payload::jsonb;
  IF (result->>'expiresAt')::bigint < extract(epoch FROM now()) OR (result->>'expiresAt')::bigint > extract(epoch FROM now())+930 THEN RETURN '{}'::jsonb; END IF;
  RETURN result;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN '{}'::jsonb;
END $f$;

CREATE FUNCTION pagapro_security.actor_id() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE c jsonb := pagapro_security.claims(); actor text;
BEGIN
  IF c->>'purpose'='login_verified' THEN
    SELECT u.id INTO actor FROM pagapro.users u WHERE u.id=c->>'authUserId' AND u.status IN ('ACTIVE','INVITED');
    RETURN actor;
  END IF;
  IF coalesce(c->>'sessionToken','')='' THEN RETURN NULL; END IF;
  SELECT s."userId" INTO actor FROM pagapro.sessions s JOIN pagapro.users u ON u.id=s."userId"
    WHERE s."tokenHash"=encode(extensions.digest(c->>'sessionToken','sha256'),'hex')
      AND s."expiresAt">now() AND u.status='ACTIVE';
  RETURN actor;
END $f$;

CREATE FUNCTION pagapro_security.login_subject() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT u.id FROM pagapro.users u WHERE u.email=pagapro_security.claims()->>'loginEmail'
    AND pagapro_security.claims()->>'purpose'='login'
$f$;

CREATE FUNCTION pagapro_security.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT coalesce((SELECT u."isPlatformAdmin" AND NOT u."mustChangePassword" FROM pagapro.users u WHERE u.id=pagapro_security.actor_id()),false)
$f$;

CREATE FUNCTION pagapro_security.selected_company() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE c jsonb := pagapro_security.claims(); company text;
BEGIN
  SELECT x.id INTO company FROM pagapro.companies x WHERE x.status='ACTIVE'
    AND ((nullif(c->>'host','') IS NOT NULL AND x."customDomain"=c->>'host')
      OR (nullif(c->>'tenantSlug','') IS NOT NULL AND x.slug=c->>'tenantSlug')) LIMIT 1;
  RETURN coalesce(company,nullif(c->>'companyId',''));
END $f$;

CREATE FUNCTION pagapro_security.company_allowed(company text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT company IS NOT NULL AND company=pagapro_security.selected_company() AND EXISTS (
    SELECT 1 FROM pagapro.user_company_memberships m JOIN pagapro.users u ON u.id=m."userId" JOIN pagapro.companies x ON x.id=m."companyId"
    WHERE m."companyId"=company AND m."userId"=pagapro_security.actor_id() AND m."isActive" AND x.status='ACTIVE' AND NOT u."mustChangePassword"
  )
$f$;

CREATE FUNCTION pagapro_security.device_row() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT to_jsonb(d) FROM pagapro.time_clock_devices d JOIN pagapro.companies x ON x.id=d."companyId"
  WHERE pagapro_security.claims()->>'purpose'='device'
    AND d."tokenHash"=encode(extensions.digest(pagapro_security.claims()->>'deviceToken','sha256'),'hex')
    AND d."isActive" AND d."pairedAt" IS NOT NULL AND x.status='ACTIVE' AND x."timeClockEnabled"
$f$;

CREATE FUNCTION pagapro_security.company_readable(company text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE c jsonb:=pagapro_security.claims(); actor text:=pagapro_security.actor_id(); subject text:=pagapro_security.login_subject();
BEGIN
  IF EXISTS (SELECT 1 FROM pagapro.user_company_memberships m WHERE m."companyId"=company AND m."isActive" AND m."userId" IN (actor,subject)) THEN RETURN true; END IF;
  IF EXISTS (SELECT 1 FROM pagapro.companies x WHERE x.id=company AND x.status='ACTIVE' AND
      ((nullif(c->>'host','') IS NOT NULL AND x."customDomain"=c->>'host') OR (nullif(c->>'tenantSlug','') IS NOT NULL AND x.slug=c->>'tenantSlug'))) THEN RETURN true; END IF;
  IF pagapro_security.device_row()->>'companyId'=company THEN RETURN true; END IF;
  IF c->>'purpose'='pairing' AND EXISTS (SELECT 1 FROM pagapro.time_clock_devices d WHERE d."companyId"=company AND d."pairingCode"=c->>'pairingCode' AND d."isActive" AND (d."pairingCodeExpires" IS NULL OR d."pairingCodeExpires">now())) THEN RETURN true; END IF;
  RETURN false;
END $f$;

-- Resolve indirect ownership without recursive RLS-policy joins. The table
-- names and traversal paths come only from the administrator-owned map.
CREATE FUNCTION pagapro_security.row_company(table_name text, row_data jsonb) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg pagapro_security.tenant_tables; parent jsonb;
BEGIN
  SELECT * INTO cfg FROM pagapro_security.tenant_tables t WHERE t.table_name=row_company.table_name;
  IF cfg.kind='company' THEN RETURN row_data->>'id'; END IF;
  IF cfg.company_column IS NOT NULL THEN RETURN row_data->>cfg.company_column; END IF;
  IF cfg.parent_table IS NOT NULL AND row_data->>cfg.parent_column IS NOT NULL THEN
    EXECUTE format('SELECT to_jsonb(p) FROM pagapro.%I p WHERE p.id::text=$1',cfg.parent_table) INTO parent USING row_data->>cfg.parent_column;
    IF parent IS NOT NULL THEN RETURN pagapro_security.row_company(cfg.parent_table,parent); END IF;
  END IF;
  RETURN NULL;
END $f$;

CREATE FUNCTION pagapro_security.references_match(table_name text, row_data jsonb, company text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE refs jsonb; ref jsonb; parent jsonb; parent_company text; parent_cfg pagapro_security.tenant_tables;
BEGIN
  SELECT foreign_keys INTO refs FROM pagapro_security.tenant_tables t WHERE t.table_name=references_match.table_name;
  FOR ref IN SELECT value FROM jsonb_array_elements(refs) LOOP
    IF row_data->>(ref->>'column') IS NULL THEN CONTINUE; END IF;
    SELECT * INTO parent_cfg FROM pagapro_security.tenant_tables t WHERE t.table_name=ref->>'table';
    IF parent_cfg.kind NOT IN ('company','tenant','indirect','membership') THEN CONTINUE; END IF;
    EXECUTE format('SELECT to_jsonb(p) FROM pagapro.%I p WHERE p.%I::text=$1',ref->>'table',ref->>'target') INTO parent USING row_data->>(ref->>'column');
    IF parent IS NULL THEN RETURN false; END IF;
    parent_company:=pagapro_security.row_company(ref->>'table',parent);
    IF parent_company IS NOT NULL AND parent_company<>company THEN RETURN false; END IF;
    IF parent_company IS NULL AND NOT parent_cfg.shared THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $f$;

CREATE FUNCTION pagapro_security.row_allowed(table_name text, row_data jsonb, operation text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE c jsonb:=pagapro_security.claims(); actor text; cfg pagapro_security.tenant_tables; company text; device jsonb;
BEGIN
  IF table_name='_prisma_migrations' THEN RETURN operation='select'; END IF;
  IF c='{}'::jsonb THEN RETURN false; END IF;
  IF c->>'purpose'='maintenance' THEN RETURN true; END IF;
  actor:=pagapro_security.actor_id();
  IF pagapro_security.is_admin() THEN RETURN true; END IF;
  SELECT * INTO cfg FROM pagapro_security.tenant_tables t WHERE t.table_name=row_allowed.table_name;
  IF NOT FOUND THEN RETURN false; END IF;
  IF cfg.kind='users' THEN
    IF operation='select' THEN
      RETURN row_data->>'id' IN (actor,pagapro_security.login_subject()) OR EXISTS (
        SELECT 1 FROM pagapro.user_company_memberships m WHERE m."userId"=row_data->>'id' AND m."isActive" AND pagapro_security.company_allowed(m."companyId")
      );
    END IF;
    RETURN operation='update' AND row_data->>'id'=actor AND
      coalesce((row_data->>'isPlatformAdmin')::boolean,false)=(SELECT u."isPlatformAdmin" FROM pagapro.users u WHERE u.id=actor);
  ELSIF cfg.kind='sessions' THEN
    RETURN row_data->>'userId'=actor;
  ELSIF cfg.kind='login_attempts' THEN
    RETURN row_data->>'email'=c->>'loginEmail' OR EXISTS (SELECT 1 FROM pagapro.users u WHERE u.id=actor AND u.email=row_data->>'email');
  ELSIF cfg.kind='company' THEN
    RETURN CASE WHEN operation='select' THEN pagapro_security.company_readable(row_data->>'id') ELSE pagapro_security.company_allowed(row_data->>'id') END;
  ELSIF cfg.kind='membership' AND operation='select' THEN
    RETURN row_data->>'userId' IN (actor,pagapro_security.login_subject()) OR pagapro_security.company_allowed(row_data->>'companyId');
  ELSIF cfg.kind='global' THEN
    RETURN operation='select' AND actor IS NOT NULL;
  ELSIF cfg.kind='brands' THEN
    RETURN operation='select' AND EXISTS (SELECT 1 FROM pagapro.companies x WHERE x."brandGroupId"=row_data->>'id' AND pagapro_security.company_allowed(x.id));
  END IF;

  IF c->>'purpose'='pairing' THEN
    RETURN table_name='time_clock_devices' AND operation='select' AND row_data->>'pairingCode'=c->>'pairingCode'
      AND (row_data->>'isActive')::boolean AND (row_data->>'pairingCodeExpires' IS NULL OR (row_data->>'pairingCodeExpires')::timestamptz>now());
  ELSIF c->>'purpose'='pairing_verified' THEN
    RETURN table_name='time_clock_devices' AND operation IN ('select','update') AND row_data->>'id'=c->>'deviceId';
  ELSIF c->>'purpose'='device' THEN
    device:=pagapro_security.device_row();
    IF device IS NULL OR pagapro_security.row_company(table_name,row_data) IS DISTINCT FROM device->>'companyId' THEN RETURN false; END IF;
    IF table_name='employees' THEN RETURN operation='select'; END IF;
    IF table_name='time_clock_devices' THEN RETURN operation IN ('select','update') AND row_data->>'id'=device->>'id'; END IF;
    IF table_name='time_clock_punches' THEN RETURN operation='select' OR (operation='insert' AND row_data->>'deviceId'=device->>'id' AND row_data->>'source'='KIOSK' AND pagapro_security.references_match(table_name,row_data,device->>'companyId')); END IF;
    RETURN false;
  END IF;

  company:=pagapro_security.row_company(table_name,row_data);
  IF company IS NULL THEN RETURN cfg.shared AND operation='select' AND actor IS NOT NULL; END IF;
  RETURN pagapro_security.company_allowed(company) AND pagapro_security.references_match(table_name,row_data,company);
END $f$;

REVOKE ALL ON ALL TABLES IN SCHEMA pagapro_security FROM PUBLIC, anon, authenticated, service_role, pagapro_runtime, pagapro_tenant_runtime;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pagapro_security FROM PUBLIC, anon, authenticated, service_role, pagapro_runtime, pagapro_tenant_runtime;
GRANT USAGE ON SCHEMA pagapro, pagapro_security TO pagapro_tenant_runtime;
GRANT EXECUTE ON FUNCTION pagapro_security.row_allowed(text,jsonb,text) TO pagapro_tenant_runtime;

DO $policies$
DECLARE t record; op text;
BEGIN
  FOR t IN SELECT table_name FROM pagapro_security.tenant_tables LOOP
    EXECUTE format('ALTER TABLE pagapro.%I ENABLE ROW LEVEL SECURITY',t.table_name);
    IF t.table_name='_prisma_migrations' THEN
      EXECUTE format('GRANT SELECT ON TABLE pagapro.%I TO pagapro_tenant_runtime',t.table_name);
    ELSE
      EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE pagapro.%I TO pagapro_tenant_runtime',t.table_name);
    END IF;
    FOREACH op IN ARRAY ARRAY['select','insert','update','delete'] LOOP
      IF t.table_name='_prisma_migrations' AND op<>'select' THEN CONTINUE; END IF;
      IF op='insert' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.%I FOR INSERT TO pagapro_tenant_runtime WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(%I),%L))',op,t.table_name,t.table_name,t.table_name,op);
      ELSIF op='update' THEN
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.%I FOR UPDATE TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(%I),%L)) WITH CHECK (pagapro_security.row_allowed(%L,to_jsonb(%I),%L))',op,t.table_name,t.table_name,t.table_name,op,t.table_name,t.table_name,op);
      ELSE
        EXECUTE format('CREATE POLICY pagapro_tenant_%s ON pagapro.%I FOR %s TO pagapro_tenant_runtime USING (pagapro_security.row_allowed(%L,to_jsonb(%I),%L))',op,t.table_name,upper(op),t.table_name,t.table_name,op);
      END IF;
    END LOOP;
  END LOOP;
END $policies$;
