import { describe, expect, it } from "vitest";
import { dossierChecklist, type DossierInput } from "./document-types";
import { uploadEmployeeDocumentPayloadSchema } from "../validations/employee-document-schemas";

const TODAY = new Date(Date.UTC(2026, 11, 20, 10));

function input(over: Partial<DossierInput> = {}): DossierInput {
  return {
    isEmployee: true,
    hasGeneratedContract: false,
    hasIban: false,
    requireMedicalCertificate: false,
    documents: [],
    today: TODAY,
    ...over,
  };
}

const keys = (r: ReturnType<typeof dossierChecklist>) => r.items.map((i) => `${i.key}:${i.done ? "1" : "0"}:${i.required ? "r" : "o"}`);

describe("dossierChecklist", () => {
  it("needs contract, identity and IBAN; medical and diploma are optional by default", () => {
    const r = dossierChecklist(input());
    expect(keys(r)).toEqual(["contract:0:r", "identity:0:r", "iban:0:r", "medical:0:o", "diploma:0:o"]);
    expect([r.done, r.total]).toEqual([0, 3]);
  });

  it("is 3/3 with a generated contract, an ID card and an IBAN", () => {
    const r = dossierChecklist(
      input({
        hasGeneratedContract: true,
        hasIban: true,
        documents: [{ documentType: "ID_CARD", isArchived: false, expiresAtIso: "2030-01-01" }],
      }),
    );
    expect([r.done, r.total]).toEqual([3, 3]);
  });

  it("accepts a passport instead of an ID card", () => {
    const r = dossierChecklist(
      input({ documents: [{ documentType: "PASSPORT", isArchived: false, expiresAtIso: null }] }),
    );
    expect(r.items.find((i) => i.key === "identity")?.done).toBe(true);
  });

  it("does not count an expired or archived ID, and says when it has expired", () => {
    const expired = dossierChecklist(
      input({ documents: [{ documentType: "ID_CARD", isArchived: false, expiresAtIso: "2026-12-19" }] }),
    );
    expect(expired.items.find((i) => i.key === "identity")).toMatchObject({ done: false, note: "Ka skaduar" });

    const lastDay = dossierChecklist(
      input({ documents: [{ documentType: "ID_CARD", isArchived: false, expiresAtIso: "2026-12-20" }] }),
    );
    expect(lastDay.items.find((i) => i.key === "identity")?.done).toBe(true);

    const archived = dossierChecklist(
      input({ documents: [{ documentType: "ID_CARD", isArchived: true, expiresAtIso: null }] }),
    );
    expect(archived.items.find((i) => i.key === "identity")).toMatchObject({ done: false, note: undefined });
  });

  it("makes the medical certificate count when the company requires it", () => {
    const r = dossierChecklist(input({ requireMedicalCertificate: true }));
    expect(r.items.find((i) => i.key === "medical")?.required).toBe(true);
    expect(r.total).toBe(4);
  });

  it("asks a contractor for identity and IBAN only", () => {
    const r = dossierChecklist(input({ isEmployee: false, requireMedicalCertificate: true }));
    expect(keys(r)).toEqual(["identity:0:r", "iban:0:r", "diploma:0:o"]);
    expect(r.total).toBe(2);
  });
});

describe("upload payload", () => {
  it("files a typed document in its type's folder, whatever folder was sent", () => {
    const parsed = uploadEmployeeDocumentPayloadSchema.parse({
      employeeId: "e1",
      category: "TJERA",
      documentType: "ID_CARD",
      title: "Letërnjoftim",
    });
    expect(parsed.category).toBe("IDENTIFIKIM");
  });

  it("keeps the chosen folder for OTHER and for untyped uploads", () => {
    expect(
      uploadEmployeeDocumentPayloadSchema.parse({
        employeeId: "e1",
        category: "DEKLARATA_PELQIME",
        documentType: "OTHER",
        title: "Deklaratë",
      }).category,
    ).toBe("DEKLARATA_PELQIME");
    expect(
      uploadEmployeeDocumentPayloadSchema.parse({ employeeId: "e1", category: "TJERA", title: "Skedar" }).category,
    ).toBe("TJERA");
  });
});
