-- Host resolution must expose only an identifier, not another company's row.
CREATE FUNCTION pagapro_security.request_company_id() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT x.id FROM pagapro.companies x WHERE x.status='ACTIVE' AND
    ((nullif(pagapro_security.claims()->>'host','') IS NOT NULL AND x."customDomain"=pagapro_security.claims()->>'host')
      OR (nullif(pagapro_security.claims()->>'tenantSlug','') IS NOT NULL AND x.slug=pagapro_security.claims()->>'tenantSlug')) LIMIT 1
$f$;
REVOKE ALL ON FUNCTION pagapro_security.request_company_id() FROM PUBLIC, anon, authenticated, service_role, pagapro_runtime;
GRANT EXECUTE ON FUNCTION pagapro_security.request_company_id() TO pagapro_tenant_runtime;

CREATE OR REPLACE FUNCTION pagapro_security.selected_company() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT coalesce(pagapro_security.request_company_id(),nullif(pagapro_security.claims()->>'companyId',''))
$f$;

CREATE OR REPLACE FUNCTION pagapro_security.company_readable(company text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE c jsonb:=pagapro_security.claims(); actor text:=pagapro_security.actor_id(); subject text:=pagapro_security.login_subject();
BEGIN
  IF EXISTS (SELECT 1 FROM pagapro.user_company_memberships m WHERE m."companyId"=company AND m."isActive" AND m."userId" IN (actor,subject)) THEN RETURN true; END IF;
  IF pagapro_security.device_row()->>'companyId'=company THEN RETURN true; END IF;
  IF c->>'purpose'='pairing' AND EXISTS (SELECT 1 FROM pagapro.time_clock_devices d WHERE d."companyId"=company AND d."pairingCode"=c->>'pairingCode' AND d."isActive" AND (d."pairingCodeExpires" IS NULL OR d."pairingCodeExpires">now())) THEN RETURN true; END IF;
  RETURN false;
END $f$;
