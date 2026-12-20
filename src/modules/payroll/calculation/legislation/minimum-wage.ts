/**
 * The statutory minimum monthly gross wage in Kosovo.
 *
 * One constant, because there used to be four and they disagreed: provisioning
 * wrote 350 into every new company's parameter set, the settings service fell
 * back to 425 for "current" and 500 for a scheduled July rise, and the engine
 * defaulted to 450 when a period carried no snapshot. A company that never
 * opened Konfigurimet therefore had its "below minimum wage" warnings measured
 * against a figure nobody had chosen.
 *
 * Payroll reads the dated table in kosovo-legal-values (the row in force for
 * the payroll month); this is its latest row, for the engine's no-snapshot
 * default and for provisioning. A test keeps the two equal.
 *
 * When the law changes, add a row there and change this line.
 */
export const KOSOVO_MINIMUM_MONTHLY_GROSS = "500";
