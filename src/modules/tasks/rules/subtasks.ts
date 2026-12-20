/** Grouped tasks whose people are closed one by one: upload, then "Kryer". */
export const UPLOAD_SUBTASK_GROUPS = ["id-missing", "medical-missing"] as const;
export type UploadSubtaskGroup = (typeof UPLOAD_SUBTASK_GROUPS)[number];

/** All grouped tasks with a per-person row. */
export type SubtaskGroup = UploadSubtaskGroup | "no-contract" | "iban-missing" | "salary-missing";

export function subtaskKey(group: SubtaskGroup, employeeId: string): string {
  return `${group}:item:${employeeId}`;
}

/** Parses "id-missing:item:<employeeId>"; null for anything that is not an upload subtask. */
export function parseUploadSubtaskKey(
  key: string,
): { group: UploadSubtaskGroup; employeeId: string } | null {
  for (const group of UPLOAD_SUBTASK_GROUPS) {
    const prefix = subtaskKey(group, "");
    if (key.startsWith(prefix) && key.length > prefix.length) {
      return { group, employeeId: key.slice(prefix.length) };
    }
  }
  return null;
}
