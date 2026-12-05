import type { Metadata } from "next";
import { absoluteSiteUrl } from "@pv/backend/domain/site-origin";
import { DEVICE_SWAP_PATH } from "./store-nav";

export const SOCIAL_IMAGE_SIZE = { width: 1200, height: 630 };
export const SOCIAL_IMAGE_PREFIX = "/social/v1";

export type SocialLayout = "home" | "editorial" | "catalogue" | "utility";
type PageCard = {
  title: string;
  description: string;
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
  "/about": {
    title: "About Us",
    description:
      "Meet Pouch Villa and learn about our store for phone cases, pouches and accessories.",
    layout: "editorial",
    canonical: true,
  },
  "/shop": {
    title: "Shop",
    description:
      "Shop phone cases, pouches and accessories. Filter by category, brand or device model.",
    layout: "catalogue",
    canonical: true,
  },
  "/categories": {
    title: "Categories",
    description:
      "Explore Pouch Villa’s product categories to find cases and accessories for your device.",
    layout: "catalogue",
    canonical: true,
  },
  "/contact": {
    title: "Contact",
    description: "Contact Pouch Villa for help with a product, an order or a general enquiry.",
    layout: "editorial",
    canonical: true,
  },
  "/returns": {
    title: "Return & Warranty Policy",
    description: "Read Pouch Villa’s policy on returns and warranty claims for your purchase.",
    layout: "utility",
    canonical: true,
  },
  "/privacy": {
    title: "Privacy Policy",
    description: "See how Pouch Villa handles personal information when you use the store.",
    layout: "utility",
    canonical: true,
  },
  "/terms": {
    title: "Terms & Conditions",
    description: "Read the terms that apply when you use Pouch Villa and shop online.",
    layout: "utility",
    canonical: true,
  },
  [DEVICE_SWAP_PATH]: {
    title: "Device Swap Enquiry",
    description: "Tell Pouch Villa about the smartphone, tablet or laptop you want to swap.",
    layout: "editorial",
    canonical: true,
  },
  "/track": {
    title: "Track your order",
    description: "Check the status of your Pouch Villa purchase using your order reference.",
    layout: "utility",
  },
  "/search": {
    title: "Search",
    description: "Search Pouch Villa for a product, brand or device model.",
    layout: "utility",
  },
  "/cart": {
    title: "Your cart",
    description: "Review the products in your Pouch Villa cart before checkout.",
    layout: "utility",
  },
  "/checkout": {
    title: "Checkout",
    description: "Enter your delivery details and place your Pouch Villa order.",
    layout: "utility",
  },
  "/account/sign-in": {
    title: "Sign in",
    description: "Sign in to view your Pouch Villa orders, saved products and delivery details.",
    layout: "utility",
  },
  "/account/register": {
    title: "Create an account",
    description:
      "Create a Pouch Villa account to save products and track your orders in one place.",
    layout: "utility",
  },
  "/account/forgot-password": {
    title: "Reset your password",
    description: "Request a password reset link for your Pouch Villa account.",
    layout: "utility",
  },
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
  return {
    ...(path === "/" ? {} : { title }),
    description,
    ...(canonical ? { alternates: { canonical: path } } : {}),
    openGraph: {
      title: shareTitle,
      description,
      type: "website",
      siteName: "Pouch Villa",
      locale: "en_NG",
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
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
  description: string,
): Metadata {
  return socialMetadata(path, {
    title,
    description,
    layout: "catalogue",
    canonical: true,
  });
}
