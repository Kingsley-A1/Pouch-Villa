import type { PDFFont } from "pdf-lib";
import type { DeviceSwapDetails } from "../domain/device-swap";
import { DEVICE_SWAP_ANSWERS, DEVICE_SWAP_CHECKS, DEVICE_SWAP_TYPES } from "../domain/device-swap";
import { INVOICE_LOGO_HEIGHT, INVOICE_LOGO_WIDTH } from "./logo-asset";
import {
  addShopPage,
  BAND,
  BRAND,
  createShopPdf,
  drawLeft,
  drawRight,
  drawRule,
  INK,
  LINE,
  MARGIN,
  MUTED,
  PAGE_HEIGHT,
  RIGHT_EDGE,
  toWinAnsi,
  widthOf,
} from "./pdf-layout";

export type DeviceSwapDocument = DeviceSwapDetails & {
  name: string;
  phone: string;
  notes: string;
  submittedAt: Date | null;
};

const TITLE = "Device Swap Enquiry";
const WIDTH = RIGHT_EDGE - MARGIN;
const LOGO_WIDTH = 80;
const LOGO_HEIGHT = (LOGO_WIDTH * INVOICE_LOGO_HEIGHT) / INVOICE_LOGO_WIDTH;
const CONTENT_BOTTOM = MARGIN + 20;

const localDateTime = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Lagos",
});

/** Keep Latin letters readable in the same standard fonts used by the invoice. */
function documentText(value: string): string {
  return toWinAnsi(
    Array.from(value.normalize("NFC"), (character) =>
      /\s/u.test(character) || toWinAnsi(character)
        ? character
        : character.normalize("NFKD").replace(/\p{Mark}/gu, ""),
    ).join(""),
  );
}

function wrapLines(value: string, font: PDFFont, size: number, availableWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of documentText(value.replace(/\s+/gu, " ")).split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (widthOf(font, candidate, size) <= availableWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    // Long, unbroken model identifiers and notes still fit inside the page.
    for (const character of word) {
      if (widthOf(font, line + character, size) > availableWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

export async function renderDeviceSwapPdf(document: DeviceSwapDocument): Promise<Uint8Array> {
  const { pdf, regular, bold, logo } = await createShopPdf(
    `${TITLE} — Pouch Villa`,
    "Bespoke Technologies",
  );
  const draft = document.submittedAt === null;
  let page = addShopPage(pdf);
  let y = PAGE_HEIGHT - MARGIN;

  const left = (text: string, x: number, baseline: number, size: number, strong = false) =>
    drawLeft(page, text, { x, y: baseline, font: strong ? bold : regular, size, colour: INK });

  page.drawImage(logo, { x: MARGIN, y: y - LOGO_HEIGHT, width: LOGO_WIDTH, height: LOGO_HEIGHT });
  drawRight(page, TITLE, { right: RIGHT_EDGE, y: y - 23, font: bold, size: 23, colour: INK });
  drawRight(page, draft ? "DRAFT COPY" : "SUBMITTED ENQUIRY", {
    right: RIGHT_EDGE,
    y: y - 43,
    font: bold,
    size: 9,
    colour: BRAND,
  });
  if (document.submittedAt !== null) {
    drawRight(page, localDateTime.format(document.submittedAt), {
      right: RIGHT_EDGE,
      y: y - 58,
      font: regular,
      size: 9,
      colour: MUTED,
    });
  }

  y -= 85;
  drawRule(page, MARGIN, y, WIDTH, LINE);
  y -= 23;
  left("PREPARED FOR", MARGIN, y, 8.5, true);
  y -= 20;
  for (const line of wrapLines(document.name, bold, 16, WIDTH)) {
    left(line || "Customer", MARGIN, y, 16, true);
    y -= 18;
  }
  left(`Phone / WhatsApp  ${documentText(document.phone)}`, MARGIN, y + 1, 10);

  y -= 30;
  left("CURRENT DEVICE", MARGIN, y, 9, true);
  y -= 18;
  const type = DEVICE_SWAP_TYPES.find(({ id }) => id === document.deviceType)?.label ?? "";
  for (const line of wrapLines(`${type} — ${document.model}`, regular, 11, WIDTH)) {
    left(line, MARGIN, y, 11);
    y -= 14;
  }
  left(
    `Battery health  ${document.batteryHealth === null ? "Not provided" : `${document.batteryHealth}%`}`,
    MARGIN,
    y,
    10,
  );

  y -= 16;
  for (const line of wrapLines(
    `Device requested — ${document.desiredDevice ?? "Not specified"}`,
    regular,
    10,
    WIDTH,
  )) {
    left(line, MARGIN, y, 10);
    y -= 14;
  }

  const rowHeight = Math.min(21, (y - CONTENT_BOTTOM) / (DEVICE_SWAP_CHECKS.length + 1));
  page.drawRectangle({ x: MARGIN, y: y - rowHeight, width: WIDTH, height: rowHeight, color: BAND });
  left("CURRENT DEVICE CONDITION", MARGIN + 10, y - 14, 8.5, true);
  drawRight(page, "RESULT", {
    right: RIGHT_EDGE - 10,
    y: y - 14,
    font: bold,
    size: 8.5,
    colour: INK,
  });
  y -= rowHeight;

  for (const check of DEVICE_SWAP_CHECKS) {
    const result = DEVICE_SWAP_ANSWERS.find(({ id }) => id === document.checks[check.id]);
    left(check.label, MARGIN + 10, y - 14, 10);
    drawRight(page, result?.label ?? "Not provided", {
      right: RIGHT_EDGE - 10,
      y: y - 14,
      font: regular,
      size: 10,
      colour: INK,
    });
    y -= rowHeight;
    drawRule(page, MARGIN, y, WIDTH, LINE, 0.55);
  }

  if (document.notes.trim()) {
    const newNotesPage = (label: string) => {
      page = addShopPage(pdf);
      y = PAGE_HEIGHT - MARGIN;
      left(TITLE, MARGIN, y, 16, true);
      y -= 30;
      left(label, MARGIN, y, 9, true);
      y -= 20;
    };
    if (y - 48 < CONTENT_BOTTOM) newNotesPage("CUSTOMER NOTES");
    else {
      y -= 24;
      left("CUSTOMER NOTES", MARGIN, y, 9, true);
      y -= 17;
    }
    for (const line of wrapLines(document.notes, regular, 10, WIDTH)) {
      if (y < CONTENT_BOTTOM) newNotesPage("NOTES CONTINUED");
      if (line) left(line, MARGIN, y, 10);
      y -= 14;
    }
  }

  for (const [index, sheet] of pdf.getPages().entries()) {
    drawRule(sheet, MARGIN, MARGIN + 4, WIDTH, LINE);
    drawLeft(
      sheet,
      draft
        ? "Send the enquiry on Pouch Villa to submit these details."
        : "Pouch Villa · Device Swap",
      {
        x: MARGIN,
        y: MARGIN - 10,
        font: regular,
        size: 8,
        colour: MUTED,
      },
    );
    drawRight(sheet, `${index + 1} / ${pdf.getPageCount()}`, {
      right: RIGHT_EDGE,
      y: MARGIN - 10,
      font: regular,
      size: 8,
      colour: MUTED,
    });
  }

  return pdf.save();
}
