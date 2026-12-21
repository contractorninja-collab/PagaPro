import { z } from "zod";

/** The name printed on documents as the person who prepared or approved them. */
export const displayNameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Emri duhet të ketë të paktën 2 karaktere.")
    .max(80, "Emri mund të ketë deri në 80 karaktere."),
});
