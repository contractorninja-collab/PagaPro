/**
 * Fields an issued document must never print blank, whichever template it
 * comes from and whatever that template's own mapping says.
 *
 * The bundled templates were seeded with only 2–7 fields marked required each,
 * so a contract with no NUI, no signer and no job description passed the check
 * and printed lines of underscores where the employer, the signature and the
 * duties belong. The mapping flags stay the template author's say for anything
 * else; these are the floor. Every key here resolves from company setup or the
 * employee record, so it is filled once there and never asked again.
 *
 * Only keys a template actually uses are checked, so `contract_end_date` binds a
 * fixed-term contract and never an open-ended one.
 *
 * Keep in step with SETUP_CONTRACT_BLOCKING_KEYS (konfigurime/setup), which
 * tells a new company before its first contract what these would block.
 */
export const ISSUE_REQUIRED_KEYS: ReadonlySet<string> = new Set([
  // Employer and signer
  "company_name",
  "company_nui",
  "company_address",
  "authorized_person_name",
  "authorized_position",
  "authorized_person_position",
  "document_date",
  "document_place",
  // Employee
  "employee_name",
  "employee_first_name",
  "employee_last_name",
  "employee_personal_number",
  "employee_position",
  "employee_address",
  // Contract terms
  "employee_job_description",
  "workplace",
  "salary_gross",
  "daily_hours",
  "weekly_hours",
  "contract_start_date",
  "contract_end_date",
  // Leave and warnings: what the decision decides
  "leave_working_days",
  "warning_measure",
]);

/**
 * Fields a termination template must have filled, by the termination type it
 * serves (`DocumentTemplate.terminationWorkflowKey`). An employer's decision has
 * to state its grounds; a resignation or a mutual agreement need not.
 *
 * Mirrors `refineReasonDetails` in terminations/validators/termination-schemas.ts,
 * which asks for the same fields when the case is opened. This catches cases
 * saved before that rule, and a template issued against a case of another type.
 */
const TERMINATION_TEMPLATE_REQUIRED_KEYS: Readonly<Record<string, readonly string[]>> = {
  NGA_PUNEDHENESI: ["termination_reason"],
  PA_PARALAJMERIM: ["termination_reason"],
  MANUAL: ["termination_details"],
};

export function templateRequiredKeys(terminationWorkflowKey: string | null | undefined): readonly string[] {
  return terminationWorkflowKey ? (TERMINATION_TEMPLATE_REQUIRED_KEYS[terminationWorkflowKey] ?? []) : [];
}
