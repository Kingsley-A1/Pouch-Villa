import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderDeviceSwapPdf } from "../src/documents/device-swap-pdf";
import { DEVICE_SWAP_CHECKS, deviceSwapEnquirySchema } from "../src/domain/device-swap";
import { pdfText } from "./helpers/pdf-text";

const answers = deviceSwapEnquirySchema.parse({
  deviceType: "smartphone",
  name: "Chíòmá Example",
  phone: "08012345678",
  model: "iPhone 13",
  desiredDevice: "iPhone 16 Pro",
  checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, "not_applicable"])),
  batteryHealth: 87,
});

describe("device swap PDF", () => {
  it("prints the customer, device and each condition on one sheet", async () => {
    const bytes = await renderDeviceSwapPdf({
      ...answers,
      submittedAt: null,
      notes: "A scratch near the charging port.",
    });

    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    const text = pdfText(bytes);
    expect(text).toContain("CUSTOMER COPY");
    expect(text).not.toContain("DRAFT COPY");
    expect(text).not.toContain("Send the enquiry");
    expect(text).toContain(answers.name);
    expect(text).toContain(answers.phone);
    expect(text).toContain("Smartphone — iPhone 13");
    expect(text).toContain("iPhone 16 Pro");
    expect(text).toContain("Battery health  87%");
    expect(text).toContain("A scratch near the charging port.");
    for (const { label } of DEVICE_SWAP_CHECKS) expect(text).toContain(label);
    expect(text.match(/Not applicable/g)).toHaveLength(DEVICE_SWAP_CHECKS.length);
  });

  it("shows the submission date and preserves long notes across pages", async () => {
    const bytes = await renderDeviceSwapPdf({
      ...answers,
      submittedAt: new Date("2026-12-05T16:00:00.000Z"),
      notes: `${"W".repeat(1980)} Last note.`,
    });

    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    const text = pdfText(bytes);
    expect(text).toContain("SUBMITTED ENQUIRY");
    expect(text).toContain("NOTES CONTINUED");
    expect(text).toContain("Last note.");
  });

  it("opens an older enquiry that has no requested device", async () => {
    const { desiredDevice: omitted, ...legacy } = answers;
    expect(omitted).toBe("iPhone 16 Pro");
    const bytes = await renderDeviceSwapPdf({
      ...legacy,
      submittedAt: new Date("2026-12-05T16:00:00.000Z"),
      notes: "",
    });

    expect(pdfText(bytes)).toContain("Device requested — Not specified");
  });
});
