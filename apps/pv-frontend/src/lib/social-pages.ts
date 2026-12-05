import type { Metadata } from "next";
import { absoluteSiteUrl } from "@pv/backend/domain/site-origin";
import { DEVICE_SWAP_PATH } from "./store-nav";

export const SOCIAL_IMAGE_SIZE = { width: 1200, height: 630 };
export const SOCIAL_IMAGE_PREFIX = "/social/v1";

export type SocialLayout = "home" | "editorial" | "catalogue" | "utility";
type PageCard = {
  title: string;
  description?: string;
  layout: SocialLayout;
  canonical?: true;
};

export const SOCIAL_PAGES = {
  "/": {
    title: "Pouch Villa",
    description:
      "Phone pouches, cases and device accessories from Pouch Villa. Browse the range, order online and pay by transfer.",
    layout: "home",
    canonical: true,
  },
  "/about": { title: "About Us", layout: "editorial", canonical: true },
  "/shop": { title: "Shop", layout: "catalogue", canonical: true },
  "/categories": { title: "Categories", layout: "catalogue", canonical: true },
  "/contact": {
    title: "Contact",
    description: "Get in touch with Pouch Villa.",
    layout: "editorial",
    canonical: true,
  },
  "/returns": { title: "Return & Warranty Policy", layout: "utility", canonical: true },
  "/privacy": { title: "Privacy Policy", layout: "utility", canonical: true },
  "/terms": { title: "Terms & Conditions", layout: "utility", canonical: true },
  [DEVICE_SWAP_PATH]: {
    title: "Device Swap Enquiry",
    description: "Tell Pouch Villa about the smartphone, tablet or laptop you want to swap.",
    layout: "editorial",
    canonical: true,
  },
  "/track": {
    title: "Track your order",
    description: "Check the status of a Pouch Villa order.",
    layout: "utility",
  },
  "/search": { title: "Search", layout: "utility" },
  "/cart": { title: "Your cart", layout: "utility" },
  "/checkout": { title: "Checkout", layout: "utility" },
  "/account/sign-in": { title: "Sign in", layout: "utility" },
  "/account/register": { title: "Create an account", layout: "utility" },
  "/account/forgot-password": { title: "Reset your password", layout: "utility" },
} as const satisfies Record<`/${string}`, PageCard>;

export function getStaticSocialPage(path: string): PageCard | undefined {
  return Object.hasOwn(SOCIAL_PAGES, path)
    ? SOCIAL_PAGES[path as keyof typeof SOCIAL_PAGES]
    : undefined;
}

function socialMetadata(path: `/${string}`, { title, description, canonical }: PageCard): Metadata {
  const url = absoluteSiteUrl(path);
  const shareTitle = path === "/" ? title : `${title} | Pouch Villa`;
  const image = {
    url: absoluteSiteUrl(`${SOCIAL_IMAGE_PREFIX}${path === "/" ? "/home" : path}`),
    ...SOCIAL_IMAGE_SIZE,
    type: "image/png",
    alt: path === "/" ? "Pouch Villa logo" : `${title} — Pouch Villa`,
  };
  const copy = description ?? SOCIAL_PAGES["/"].description;
  return {
    ...(path === "/" ? {} : { title }),
    ...(description ? { description } : {}),
    ...(canonical ? { alternates: { canonical: path } } : {}),
    openGraph: {
      title: shareTitle,
      description: copy,
      type: "website",
      siteName: "Pouch Villa",
      locale: "en_NG",
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description: copy,
      images: [image],
    },
  };
}

export function staticSocialMetadata(path: keyof typeof SOCIAL_PAGES): Metadata {
  return socialMetadata(path, SOCIAL_PAGES[path]);
}

export function catalogueSocialMetadata(
  path: `/products/${string}` | `/browse/${string}`,
  title: string,
  description?: string,
): Metadata {
  return socialMetadata(path, {
    title,
    ...(description ? { description } : {}),
    layout: "catalogue",
    canonical: true,
  });
}
