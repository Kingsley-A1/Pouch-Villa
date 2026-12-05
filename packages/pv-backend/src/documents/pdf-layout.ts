import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { invoiceLogoPng } from "./logo-asset";

/** A4 in points. Nigerian office printing is A4, not Letter. */
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
export const MARGIN = 56;
export const RIGHT_EDGE = PAGE_WIDTH - MARGIN;

/** The same palette the transactional emails use, so the two look like one shop. */
export const INK = rgb(0.09, 0.09, 0.09);
export const MUTED = rgb(0.46, 0.43, 0.41);
export const LINE = rgb(0.89, 0.86, 0.84);
export const BAND = rgb(0.968, 0.953, 0.945);
export const BRAND = rgb(0.89, 0.024, 0.075);
export const PAPER = rgb(1, 1, 1);

/**
 * WinAnsi is the encoding every PDF viewer has always had, and the standard
 * fonts are limited to it. A character outside it does not degrade — pdf-lib
 * throws, which would turn one oddly-typed product name into a customer who
 * cannot download their receipt at all.
 *
 * So text is folded into the encoding before it is ever drawn. The common
 * typographic characters that reach here from a product description are mapped
 * to something equivalent; anything genuinely outside Latin is dropped rather
 * than substituted, because a row of question marks reads as a broken document
 * while a missing character reads as a name.
 *
 * The naira sign is mapped rather than dropped: it is the one symbol likely to
 * be typed into a description, and losing it silently would change what an
 * amount appears to say. The invoice's total draws its own ₦ as artwork.
 */
const SUBSTITUTIONS: ReadonlyMap<string, string> = new Map([
  ["₦", "NGN"], // ₦
  ["→", "->"],
  ["←", "<-"],
  [" ", " "],
  ["⁄", "/"],
]);

/** Latin-1 plus the handful of typographic characters WinAnsi adds at 0x80–0x9F. */
const WIN_ANSI_EXTRAS = new Set(
  [
    0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
    0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
    0x0153, 0x017e, 0x0178,
  ].map((point) => String.fromCodePoint(point)),
);

export function toWinAnsi(value: string): string {
  let out = "";
  for (const character of value) {
    const substitute = SUBSTITUTIONS.get(character);
    if (substitute !== undefined) {
      out += substitute;
      continue;
    }
    const point = character.codePointAt(0);
    if (point === undefined) continue;
    // Control characters would draw as boxes or nothing; a tab or newline
    // reaching a single-line cell becomes a space so words do not run together.
    if (point < 0x20) {
      out += point === 0x09 || point === 0x0a || point === 0x0d ? " " : "";
      continue;
    }
    if (point <= 0xff || WIN_ANSI_EXTRAS.has(character)) {
      out += character;
      continue;
    }
  }
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

export function widthOf(font: PDFFont, text: string, size: number): number {
  return font.widthOfTextAtSize(text, size);
}

export type Ink = ReturnType<typeof rgb>;

export function drawLeft(
  page: PDFPage,
  text: string,
  options: { x: number; y: number; font: PDFFont; size: number; colour: Ink },
): void {
  page.drawText(text, {
    x: options.x,
    y: options.y,
    font: options.font,
    size: options.size,
    color: options.colour,
  });
}

export function drawRight(
  page: PDFPage,
  text: string,
  options: { right: number; y: number; font: PDFFont; size: number; colour: Ink },
): void {
  page.drawText(text, {
    x: options.right - widthOf(options.font, text, options.size),
    y: options.y,
    font: options.font,
    size: options.size,
    color: options.colour,
  });
}

export function drawRule(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  colour: Ink,
  height = 0.7,
) {
  page.drawRectangle({ x, y, width, height, color: colour });
}

export async function createShopPdf(title: string, creator: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(toWinAnsi(title));
  pdf.setProducer(creator);
  pdf.setCreator(creator);

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(invoiceLogoPng);
  return { pdf, regular, bold, logo };
}

export function addShopPage(pdf: PDFDocument): PDFPage {
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  drawRule(page, 0, PAGE_HEIGHT - 5, PAGE_WIDTH, BRAND, 5);
  return page;
}
