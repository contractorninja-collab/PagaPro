import { describe, expect, it } from "vitest";
import { filenameFromDisposition } from "./installed-app-files";

describe("filenameFromDisposition", () => {
  it("decodes the URL-encoded names the routes send", () => {
    expect(filenameFromDisposition('attachment; filename="Fletëpagesa_Dhjetor%202026.pdf"', "x")).toBe(
      "Fletëpagesa_Dhjetor 2026.pdf",
    );
    expect(filenameFromDisposition('inline; filename="P%C3%ABrmbledhje.pdf"', "x")).toBe("Përmbledhje.pdf");
  });

  it("prefers filename* when present", () => {
    expect(
      filenameFromDisposition(`attachment; filename="a.pdf"; filename*=UTF-8''Libri%20i%20Pagave.xlsx`, "x"),
    ).toBe("Libri i Pagave.xlsx");
  });

  it("falls back when there is no header or name", () => {
    expect(filenameFromDisposition(null, "dokument")).toBe("dokument");
    expect(filenameFromDisposition("attachment", "dokument")).toBe("dokument");
  });

  it("keeps a name that is not valid percent-encoding", () => {
    expect(filenameFromDisposition('attachment; filename="100%.csv"', "x")).toBe("100%.csv");
  });
});
