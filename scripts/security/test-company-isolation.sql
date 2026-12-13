-- Run inside an administrator-owned transaction, ALWAYS rolled back by the
-- caller. test.* settings are supplied by the test harness, not production.
-- Temporary test sessions, departments and kiosk devices are all rolled back.
INSERT INTO pagapro.sessions (id,"tokenHash","userId","expiresAt","createdAt")
VALUES ('rls-integration-session',encode(extensions.digest(current_setting('test.token'),'sha256'),'hex'),current_setting('test.user_a'),now()+interval '10 minutes',now());
SELECT set_config('test.employee_b',(SELECT id FROM pagapro.employees WHERE "companyId"=current_setting('test.company_b') LIMIT 1),true);
SELECT set_config('test.bank_count',(SELECT count(*)::text FROM pagapro.employee_bank_accounts b JOIN pagapro.employees e ON e.id=b."employeeId" WHERE e."companyId"=current_setting('test.company_a')),true);
SELECT set_config('test.payroll_count',(SELECT count(*)::text FROM pagapro.payroll_entries e JOIN pagapro.payrolls p ON p.id=e."payrollId" WHERE p."companyId"=current_setting('test.company_a')),true);
SELECT set_config('test.document_count',(SELECT count(*)::text FROM pagapro.document_generation_artifacts WHERE "companyId"=current_setting('test.company_a')),true);
SELECT set_config('test.total_employees',(SELECT count(*)::text FROM pagapro.employees),true);
SELECT set_config('test.login_email',(SELECT email FROM pagapro.users WHERE id=current_setting('test.user_a')),true);
UPDATE pagapro.companies SET "timeClockEnabled"=true WHERE id=current_setting('test.company_a');
UPDATE pagapro.companies SET "customDomain"='rls-other.example.invalid' WHERE id=current_setting('test.company_b');
INSERT INTO pagapro.time_clock_devices(id,"companyId",label,"tokenHash","pairedAt","createdAt","updatedAt")
VALUES('rls-integration-device',current_setting('test.company_a'),'RLS test device',encode(extensions.digest(current_setting('test.token')||'device','sha256'),'hex'),now(),now(),now());
INSERT INTO pagapro.time_clock_devices(id,"companyId",label,"tokenHash","pairingCode","pairingCodeExpires","createdAt","updatedAt")
VALUES('rls-pairing-device',current_setting('test.company_a'),'RLS pairing device','unpaired:rls-test','RLS-TEST',now()+interval '1 hour',now(),now());
DO $contexts$ DECLARE purpose text; payload text; signature text; extra jsonb;
BEGIN
  FOREACH purpose IN ARRAY ARRAY['login','login_verified','device','pairing','pairing_verified','foreign_host'] LOOP
    extra:=CASE purpose
      WHEN 'login' THEN jsonb_build_object('loginEmail',current_setting('test.login_email'))
      WHEN 'login_verified' THEN jsonb_build_object('authUserId',current_setting('test.user_a'),'companyId',current_setting('test.company_a'))
      WHEN 'device' THEN jsonb_build_object('deviceToken',current_setting('test.token')||'device')
      WHEN 'pairing' THEN jsonb_build_object('pairingCode','RLS-TEST')
      WHEN 'pairing_verified' THEN jsonb_build_object('deviceId','rls-pairing-device')
      WHEN 'foreign_host' THEN jsonb_build_object('sessionToken',current_setting('test.token'),'companyId',current_setting('test.company_a'),'host','rls-other.example.invalid') END;
    payload:=(extra||jsonb_build_object('purpose',CASE WHEN purpose='foreign_host' THEN 'request' ELSE purpose END,'expiresAt',extract(epoch FROM now())::bigint+900))::text;
    SELECT encode(extensions.hmac(convert_to(payload,'UTF8'),k.secret,'sha256'),'hex') INTO signature FROM pagapro_security.context_key k WHERE id;
    PERFORM set_config('test.context_'||purpose,payload,true);
    PERFORM set_config('test.signature_'||purpose,signature,true);
  END LOOP;
END $contexts$;
GRANT pagapro_tenant_runtime TO postgres;
SET LOCAL ROLE pagapro_tenant_runtime;

-- No signed context, bad signatures, expired contexts and forged company
-- selection must all fail closed, including filterless queries.
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Missing context leaked employee data'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_a'),true),set_config('pagapro.signature','invalid',true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Bad signature leaked employee data'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_expired'),true),set_config('pagapro.signature',current_setting('test.signature_expired'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Expired context leaked employee data'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_forged'),true),set_config('pagapro.signature',current_setting('test.signature_forged'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Non-member selected another company'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_foreign_host'),true),set_config('pagapro.signature',current_setting('test.signature_foreign_host'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Foreign host did not override the company cookie'; END IF;
  IF (SELECT count(*) FROM pagapro.companies WHERE id=current_setting('test.company_b'))<>0 THEN RAISE EXCEPTION 'Host resolution exposed another company record'; END IF;
  IF pagapro_security.request_company_id() IS DISTINCT FROM current_setting('test.company_b') THEN RAISE EXCEPTION 'Narrow host-resolution function failed'; END IF;
END $test$;

SELECT set_config('pagapro.context',current_setting('test.context_a'),true),set_config('pagapro.signature',current_setting('test.signature_a'),true);
DO $test$ DECLARE n bigint; BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.employee_count')::bigint THEN RAISE EXCEPTION 'Own-company filterless read failed'; END IF;
  IF (SELECT count(*) FROM pagapro.employees WHERE "companyId"=current_setting('test.company_b'))<>0 THEN RAISE EXCEPTION 'Cross-company employee read succeeded'; END IF;
  IF (SELECT count(*) FROM pagapro.employee_bank_accounts)<>current_setting('test.bank_count')::bigint THEN RAISE EXCEPTION 'Indirect bank ownership failed'; END IF;
  IF (SELECT count(*) FROM pagapro.payroll_entries)<>current_setting('test.payroll_count')::bigint THEN RAISE EXCEPTION 'Indirect payroll ownership failed'; END IF;
  IF (SELECT count(*) FROM pagapro.document_generation_artifacts)<>current_setting('test.document_count')::bigint THEN RAISE EXCEPTION 'Document metadata isolation failed'; END IF;
  UPDATE pagapro.employees SET "firstName"="firstName" WHERE "companyId"=current_setting('test.company_b'); GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Cross-company update succeeded'; END IF;
  DELETE FROM pagapro.employees WHERE "companyId"=current_setting('test.company_b'); GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Cross-company delete succeeded'; END IF;
  BEGIN
    INSERT INTO pagapro.departments(id,name,"companyId","createdAt","updatedAt") VALUES('rls-cross-probe','RLS probe',current_setting('test.company_b'),now(),now());
    RAISE EXCEPTION 'Cross-company insert succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO pagapro.authorized_representatives(id,"companyId","employeeId","fullName","createdAt","updatedAt")
    VALUES('rls-reference-probe',current_setting('test.company_a'),current_setting('test.employee_b'),'RLS probe',now(),now());
    RAISE EXCEPTION 'Cross-company foreign-key insertion succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO pagapro.departments(id,name,"companyId","createdAt","updatedAt") VALUES('rls-own-probe','RLS probe',current_setting('test.company_a'),now(),now());
  UPDATE pagapro.departments SET name='RLS updated probe' WHERE id='rls-own-probe'; GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Own-company update failed'; END IF;
  BEGIN
    UPDATE pagapro.departments SET "companyId"=current_setting('test.company_b') WHERE id='rls-own-probe';
    RAISE EXCEPTION 'Moving an owned row to another company succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  DELETE FROM pagapro.departments WHERE id='rls-own-probe'; GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Own-company delete failed'; END IF;
  BEGIN
    PERFORM secret FROM pagapro_security.context_key;
    RAISE EXCEPTION 'Runtime role could read the signing key';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;

-- Password lookup is scoped to the submitted email and does not grant access
-- to employee data. Only the signed post-password step can create a session.
SELECT set_config('pagapro.context',current_setting('test.context_login'),true),set_config('pagapro.signature',current_setting('test.signature_login'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.users)<>1 THEN RAISE EXCEPTION 'Login lookup was not scoped to one user'; END IF;
  IF (SELECT count(*) FROM pagapro.user_company_memberships)=0 THEN RAISE EXCEPTION 'Login membership lookup failed'; END IF;
  IF (SELECT count(*) FROM pagapro.employees)<>0 THEN RAISE EXCEPTION 'Pre-password lookup could read company data'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_login_verified'),true),set_config('pagapro.signature',current_setting('test.signature_login_verified'),true);
DO $test$ DECLARE n bigint; BEGIN
  UPDATE pagapro.users SET "lastLoginAt"="lastLoginAt" WHERE id=current_setting('test.user_a'); GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Verified login could not update its user'; END IF;
  INSERT INTO pagapro.sessions(id,"tokenHash","userId","expiresAt","createdAt")
  VALUES('rls-created-session','rls-test-hash',current_setting('test.user_a'),now()+interval '1 minute',now());
  BEGIN
    UPDATE pagapro.users SET "isPlatformAdmin"=true WHERE id=current_setting('test.user_a');
    RAISE EXCEPTION 'User could elevate itself to platform admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;

-- A multi-company account must still see only the selected company's rows.
SELECT set_config('pagapro.context',current_setting('test.context_multi_a'),true),set_config('pagapro.signature',current_setting('test.signature_multi_a'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.multi_a_count')::bigint THEN RAISE EXCEPTION 'Multi-company account mixed company data'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_multi_b'),true),set_config('pagapro.signature',current_setting('test.signature_multi_b'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.multi_b_count')::bigint THEN RAISE EXCEPTION 'Company switching failed'; END IF;
END $test$;

-- Kiosk tokens see only their company and cannot read bank/payroll data.
SELECT set_config('pagapro.context',current_setting('test.context_device'),true),set_config('pagapro.signature',current_setting('test.signature_device'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.employee_count')::bigint THEN RAISE EXCEPTION 'Kiosk company scope failed'; END IF;
  IF (SELECT count(*) FROM pagapro.employee_bank_accounts)<>0 OR (SELECT count(*) FROM pagapro.payrolls)<>0 THEN RAISE EXCEPTION 'Kiosk could read financial tables'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_pairing'),true),set_config('pagapro.signature',current_setting('test.signature_pairing'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.time_clock_devices)<>1 THEN RAISE EXCEPTION 'Pairing lookup was not restricted to one device'; END IF;
  IF (SELECT count(*) FROM pagapro.companies)<>1 THEN RAISE EXCEPTION 'Pairing could not read its company'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_pairing_verified'),true),set_config('pagapro.signature',current_setting('test.signature_pairing_verified'),true);
DO $test$ DECLARE n bigint; BEGIN
  UPDATE pagapro.time_clock_devices SET "pairingCode"=NULL,"pairedAt"=now() WHERE id='rls-pairing-device'; GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Pairing transition was rejected'; END IF;
END $test$;

-- The explicit, signed platform-admin and authenticated-job paths still work.
SELECT set_config('pagapro.context',current_setting('test.context_admin'),true),set_config('pagapro.signature',current_setting('test.signature_admin'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.total_employees')::bigint THEN RAISE EXCEPTION 'Platform admin lost access'; END IF;
END $test$;
SELECT set_config('pagapro.context',current_setting('test.context_job'),true),set_config('pagapro.signature',current_setting('test.signature_job'),true);
DO $test$ BEGIN
  IF (SELECT count(*) FROM pagapro.employees)<>current_setting('test.total_employees')::bigint THEN RAISE EXCEPTION 'Authenticated background job lost access'; END IF;
END $test$;
RESET ROLE;
SELECT 'Company RLS: deny, allow, switch, child rows, documents, login, kiosks, pairing, admin and jobs passed' AS result;
