// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { Metadata } from "next";
import { GET } from "@/app/social/v1/[...page]/route";
import { metadata as aboutMetadata } from "@/app/(store)/about/page";
import { metadata as deviceSwapMetadata } from "@/app/(store)/device-swap/page";
import { catalogueSocialMetadata, SOCIAL_PAGES, staticSocialMetadata } from "@/lib/social-pages";

vi.mock("@pv/backend/services/catalogue", () => ({
  getPublishedProductBySlug: async (slug: string) =>
    slug === "case"
      ? { name: "A protective case for a newer phone with reinforced corners and a matte finish" }
      : null,
  getCategoryBySlug: async (slug: string) => (slug === "pouches" ? { name: "Pouches" } : null),
  getBrandBySlug: async (slug: string) => (slug === "example" ? { name: "Example" } : null),
}));

function firstImage(metadata: Metadata) {
  const images = metadata.openGraph?.images;
  return Array.isArray(images) ? images[0] : images;
}

function renderPage(...page: string[]) {
  return GET(new Request("https://example.test"), { params: Promise.resolve({ page }) });
}

describe("Pouch Villa social preview cards", () => {
  it("gives every public page its own description and card URL", () => {
    expect(aboutMetadata.title).toBe("About Us");
    expect(deviceSwapMetadata).toEqual(staticSocialMetadata("/device-swap"));
    const pages = Object.keys(SOCIAL_PAGES).map((path) => {
      const metadata = staticSocialMetadata(path as keyof typeof SOCIAL_PAGES);
      const image = firstImage(metadata);
      expect(image).toMatchObject({ width: 1200, height: 630 });
      expect(metadata.twitter?.images).toEqual([image]);
      expect(metadata.description).toBeTruthy();
      expect(metadata.openGraph?.description).toBe(metadata.description);
      expect(metadata.twitter?.description).toBe(metadata.description);
      const url = image && typeof image === "object" && "url" in image ? image.url : "";
      expect(String(url)).toMatch(/\/social\/v1\//);
      expect(metadata.openGraph && "url" in metadata.openGraph && metadata.openGraph.url).toBe(
        new URL(path, String(url)).href,
      );
      return { url, description: metadata.description };
    });
    expect(new Set(pages.map((page) => page.url)).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(pages.length);
  });

  it("keeps catalogue cards tied to the canonical category or product", () => {
    const description = "Browse Example Pouches at Pouch Villa.";
    const category = catalogueSocialMetadata(
      "/browse/pouches/example",
      "Example Pouches",
      description,
    );
    expect(category.alternates?.canonical).toBe("/browse/pouches/example");
    expect(category.openGraph?.description).toBe(description);
    expect(firstImage(category)).toMatchObject({
      url: expect.stringContaining("/social/v1/browse/pouches/example"),
      alt: "Example Pouches — Pouch Villa",
    });
  });

  it.each([
    [["home"], { r: 255, g: 255, b: 255 }],
    [["about"], { r: 227, g: 6, b: 19 }],
    [["products", "case"], { r: 185, g: 2, b: 12 }],
  ] as const)("renders %j as a 1200×630 PNG with its own treatment", async (page, expected) => {
    const response = await renderPage(...page);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    const png = sharp(Buffer.from(await response.arrayBuffer()));
    expect(await png.metadata()).toMatchObject({ width: 1200, height: 630 });
    const [r, g, b] = await png
      .extract({ left: 1196, top: 620, width: 1, height: 1 })
      .raw()
      .toBuffer();
    expect({ r, g, b }).toEqual(expected);
  });

  it("declines unknown paths and keeps private routes out of the public image service", async () => {
    expect((await renderPage("account", "details")).status).toBe(404);
    expect((await renderPage("admin")).status).toBe(404);
    expect((await renderPage("products", "missing")).status).toBe(404);
  });
});
