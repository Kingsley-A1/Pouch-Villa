import { z } from "zod";
import { CONTACT_STATUSES } from "./contact-status";
import { MINIMUM_PASSWORD_LENGTH } from "../auth/password";
import { STAFF_ROLES } from "../auth/role-codes";
import { normalisePhone } from "./phone";
import { SECTION_LAYOUTS } from "./section-layout";
import { PAYMENT_METHODS, PAYMENT_TIMINGS } from "./payment-method";

/**
 * Validation schemas shared between a form (a Server Action) and, eventually, the
 * matching `app/api/v1/*` route — one schema per boundary, per AGENTS.md §3.
 */

const koboAmount = z.coerce.number().int().min(0).max(1_000_000_000);

export const adminSearchQuerySchema = z.object({
  q: z.string().trim().max(120),
  limit: z.coerce.number().int().min(1).max(20).default(12),
});

/**
 * `GET /api/v1/products`. Every filter is optional and an empty value means "not
 * filtered", so a form that submits a blank select behaves like one that omitted
 * it.
 *
 * `limit` is capped at the service's own maximum rather than trusted: the service
 * clamps too, but a request asking for 10 000 rows should be told no, not
 * silently handed 100.
 */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

export const productListQuerySchema = z.object({
  category: optionalText(120),
  brand: optionalText(120),
  device: optionalText(120),
  q: optionalText(120),
  cursor: optionalText(400),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const passwordSchema = z
  .string()
  .min(MINIMUM_PASSWORD_LENGTH, `At least ${MINIMUM_PASSWORD_LENGTH} characters`);

/**
 * A staff access change, with the note the CEO writes to go with it (Q11).
 *
 * The message is optional because cutting off access must never be blocked by a
 * blank field — but when one is written it has to be substantial enough to be
 * worth sending, so a stray space does not produce an email containing nothing.
 */
export const staffStatusChangeSchema = z.object({
  status: z.enum(["active", "suspended"]),
  message: z
    .string()
    .trim()
    .max(2000)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .refine((value) => value === null || value.length >= 10, {
      message: "Write at least a sentence, or send it without a message.",
    }),
});

export const roleCodeMintSchema = z.object({
  role: z.enum(STAFF_ROLES),
  label: z.string().trim().max(200).optional(),
  maxUses: z.coerce.number().int().min(1).max(1000).default(1),
  ttlMinutes: z.coerce
    .number()
    .int()
    .min(1)
    .max(60 * 24 * 30)
    .default(60 * 24 * 7),
});

export const claimRoleCodeSchema = z.object({
  code: z.string().trim().min(4).max(32),
  email: z.string().trim().email().max(320),
  fullName: z.string().trim().min(1).max(200),
  password: passwordSchema,
});

export const staffLoginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1, "Required"),
});

export const emailCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
});

/**
 * No `slug` on any of these, for the same reason `productSchema` has none: it is
 * derived from the name in the service layer. Staff should not have to know what
 * a slug is, and a hand-typed one is a standing source of broken URLs and
 * duplicate-key errors that a person then has to resolve by inventing a suffix.
 */
export const categorySchema = z.object({
  parentId: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  /**
   * Whether products in this section are chosen by the device they fit.
   *
   * Defaults true — the behaviour every category had before the column existed —
   * so a caller that predates it keeps creating device-fitting sections.
   */
  fitsDevices: z.coerce.boolean().default(true),
});

export const brandSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

/**
 * A home-page section. The kind decides which reference is required, so the
 * refinement lives here rather than only in the service — the form and any
 * future API client get the same message, from the same schema.
 */
export const homeSectionSchema = z
  .object({
    kind: z.enum(["category", "brand", "collection"]),
    layout: z.enum(SECTION_LAYOUTS).default("grid"),
    title: z.string().trim().min(1).max(80),
    subtitle: z.string().trim().max(160).nullable(),
    categoryId: z.string().uuid().nullable(),
    brandId: z.string().uuid().nullable(),
    maxItems: z.coerce.number().int().min(1).max(24).default(8),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  })
  .refine((value) => value.kind !== "category" || value.categoryId !== null, {
    message: "Choose the category this section shows.",
    path: ["categoryId"],
  })
  .refine((value) => value.kind !== "brand" || value.brandId !== null, {
    message: "Choose the brand this section shows.",
    path: ["brandId"],
  });

export const heroSlideSchema = z.object({
  kicker: z.string().trim().max(40).nullable(),
  headline: z.string().trim().min(1).max(80),
  /**
   * A path inside this shop, never a URL.
   *
   * The hero is the most prominent link on the site, so an admin able to point
   * it anywhere is an admin able to turn the shop own front page into an open
   * redirect - a phishing lure wearing Pouch Villa branding. Requiring a single
   * leading slash and rejecting a double one, which a browser reads as a
   * protocol-relative URL to another host, keeps it inside the app.
   */
  href: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine((value) => value.startsWith("/") && !value.startsWith("//"), {
      message: "Use a path inside the shop, such as /shop or /browse/pouches.",
    }),
  ctaLabel: z.string().trim().max(30).nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const deliveryZoneSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    lga: z.string().trim().max(120).nullable(),
    feeKobo: koboAmount,
    minDays: z.coerce.number().int().min(0).max(90).nullable(),
    maxDays: z.coerce.number().int().min(0).max(90).nullable(),
  })
  .refine(
    (value) => value.minDays === null || value.maxDays === null || value.maxDays >= value.minDays,
    {
      message: "Maximum days cannot be less than minimum days",
      path: ["maxDays"],
    },
  );

export const deviceSchema = z.object({
  brandId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  releasedYear: z.coerce.number().int().min(1990).max(2100).nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  /**
   * The device class, and nullable on purpose.
   *
   * A model filed under no class is a perfectly good model, and requiring one
   * would mean sorting the whole catalogue before a single device could be
   * saved. The service checks the class belongs to the chosen brand.
   */
  lineId: z.string().uuid().nullable().default(null),
});

export const deviceLineSchema = z.object({
  brandId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

/**
 * No `slug` and no `summary`.
 *
 * The slug is derived from the name in the service layer — staff should not have
 * to know what one is, and a hand-typed slug is a standing source of broken URLs.
 * Summary was collapsed into `description`: two overlapping prose fields made
 * every product entry a decision about which to fill in, and the card never
 * rendered summary anyway.
 */
export const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).nullable(),
  brandId: z.string().uuid().nullable(),
  categoryIds: z.array(z.string().uuid()).default([]),
  deviceIds: z.array(z.string().uuid()).default([]),
});

/** Not exhaustive — a variant may set any subset of the known axes, or none. */
export const VARIANT_AXES = ["colour", "size", "model"] as const;

export const variantSchema = z.object({
  priceKobo: koboAmount,
  compareAtKobo: koboAmount.nullable(),
  axes: z
    .record(z.string(), z.string().trim().max(80))
    .refine(
      (value) =>
        Object.keys(value).every((key) => (VARIANT_AXES as readonly string[]).includes(key)),
      "Unknown variant axis",
    )
    .default({}),
});

export const stockAdjustmentSchema = z.object({
  delta: z.coerce
    .number()
    .int()
    .refine((value) => value !== 0, "Must not be zero"),
  reason: z.enum(["received", "sold", "returned", "adjustment", "damaged", "reserved", "released"]),
  note: z.string().trim().max(500).nullable(),
});

/**
 * Settings forms.
 *
 * Each schema is paired with the list of keys the form submits, and the action
 * reads *that list* rather than a hand-written set of `formData.get` calls. The
 * two drifting apart is not hypothetical: `policy.returns` was added to the
 * schema and the form but never to the action's reads, so every attempt to save
 * a policy page failed validation with "Check the form" and no policy content
 * could be edited from the admin at all. Deriving both from one list is what
 * makes that impossible rather than merely fixed.
 */
export const BANK_SETTING_FIELDS = [
  "bank.account_name",
  "bank.account_number",
  "bank.bank_name",
] as const;

export const STORE_SETTING_FIELDS = [
  "store.address",
  "store.opening_hours",
  "store.whatsapp_number",
  "store.contact_email",
  "store.hero_headline",
  "store.hero_subtitle",
  "store.invoice_terms",
] as const;

/**
 * The announcement bar's own fields, split out of `STORE_SETTING_FIELDS`.
 *
 * Its own list, schema and action — the fourth of the same shape bank, store and
 * policy already use — so the bar gets its own titled section on the settings
 * page. It was a fieldset inside "Store details" and the client could not find
 * it, which for a feature whose whole job is to be edited is the same as it not
 * existing.
 *
 * Splitting the list is what makes two forms safe: each action reads only its
 * own fields, so neither can blank the other's keys on save.
 */
export const ANNOUNCEMENT_SETTING_FIELDS = [
  "store.announcement",
  "store.locations",
  "store.instagram_url",
  "store.facebook_url",
  "store.x_url",
] as const;

export const POLICY_SETTING_FIELDS = [
  "policy.about",
  "policy.returns",
  "policy.privacy",
  "policy.terms",
] as const;

export const settingsFormSchema = z.object({
  "bank.account_name": z.string().trim().max(200),
  "bank.account_number": z.string().trim().max(20),
  "bank.bank_name": z.string().trim().max(120),
});

export const storeSettingsFormSchema = z.object({
  "store.address": z.string().trim().max(500),
  "store.opening_hours": z.string().trim().max(500),
  "store.whatsapp_number": z.string().trim().max(20),
  "store.contact_email": z.string().trim().email().max(320).or(z.literal("")),
  "store.hero_headline": z.string().trim().max(200),
  "store.hero_subtitle": z.string().trim().max(300),
  // The terms printed at the foot of every invoice and receipt. Kept short
  // because the block has a fixed height on the page — five lines at most, and
  // the renderer truncates rather than letting it push the layout around.
  "store.invoice_terms": z.string().trim().max(400),
});

export const announcementSettingsFormSchema = z.object({
  // One sentence, because it scrolls past on a phone and a paragraph would
  // never be read. Blank means the bar does not render at all.
  "store.announcement": z.string().trim().max(200),
  // One location per line — the contact row lists them, and a shop that adds a
  // branch should not need a deployment or a new settings key to say so.
  "store.locations": z.string().trim().max(500),
  // A real URL or nothing. A half-typed handle would render as a dead link on
  // every page of the shop, which is worse than no icon.
  "store.instagram_url": z.string().trim().url().max(300).or(z.literal("")),
  "store.facebook_url": z.string().trim().url().max(300).or(z.literal("")),
  "store.x_url": z.string().trim().url().max(300).or(z.literal("")),
});

export const policySettingsFormSchema = z.object({
  "policy.about": z.string().trim().max(20_000),
  "policy.returns": z.string().trim().max(20_000),
  "policy.privacy": z.string().trim().max(20_000),
  "policy.terms": z.string().trim().max(20_000),
});

// ---------------------------------------------------------------------------
// Commerce boundaries — Phase 3.
//
// One schema per boundary, shared between the `app/api/v1` route handler and the
// Server Action that adapts a form onto the same service (ADR 0003).
// ---------------------------------------------------------------------------

/**
 * Accepts every shape a Nigerian mobile number is actually typed in and stores
 * the canonical one. The transform is part of the schema rather than the service
 * because ADR 0002 makes this number security-bearing for order tracking, and a
 * number that reaches storage un-normalised is a customer locked out of their
 * own order.
 */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Required")
  .transform((value, ctx) => {
    const normalised = normalisePhone(value);
    if (normalised === null) {
      ctx.addIssue({ code: "custom", message: "Enter a Nigerian mobile number" });
      return z.NEVER;
    }
    return normalised;
  });

export const customerSignUpSchema = z.object({
  email: z.string().trim().email().max(320),
  password: passwordSchema,
  fullName: z.string().trim().min(1).max(200).nullable().default(null),
  phone: phoneSchema.nullable().default(null),
});

export const customerLoginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1, "Required"),
});

export const passwordResetRequestSchema = z.object({
  email: z.string().trim().email().max(320),
});

export const passwordResetCompleteSchema = z.object({
  email: z.string().trim().email().max(320),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
  password: passwordSchema,
});

export const cartItemSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
});

export const cartQuantitySchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.coerce.number().int().min(0).max(99),
});

export const FULFILMENTS = ["delivery", "pickup"] as const;

/**
 * Checkout. The delivery branch is validated as a whole rather than field by
 * field: a delivery order without an address is the failure that produces an
 * order nobody can deliver, and it must be impossible at the boundary.
 */
export const checkoutSchema = z
  .object({
    contactName: z.string().trim().min(1, "Required").max(200),
    contactEmail: z.string().trim().email().max(320),
    contactPhone: phoneSchema,
    fulfilment: z.enum(FULFILMENTS),
    deliveryZoneId: z.string().uuid().nullable().default(null),
    deliveryLga: z.string().trim().max(120).nullable().default(null),
    deliveryAddress: z.string().trim().max(500).nullable().default(null),
    deliveryLandmark: z.string().trim().max(200).nullable().default(null),
    customerNote: z.string().trim().max(1000).nullable().default(null),
    // ADR 0002: ticked by default, and a real choice.
    createAccount: z.coerce.boolean().default(true),

    // How and when they mean to pay. Defaulted to the online transfer that was
    // the only option before this existed, so an older client — the POS the
    // client already runs, say — keeps working without sending these at all.
    paymentTiming: z.enum(PAYMENT_TIMINGS).default("online"),
    preferredPaymentMethod: z.enum(PAYMENT_METHODS).default("bank_transfer"),
    // The wall-clock time the customer typed, in Lagos. Resolved to an instant
    // by the service — a schema that parsed it here would have to know the
    // offset, and that knowledge belongs in one place.
    preferredPickupLocal: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time")
      .nullable()
      .default(null),
  })
  .refine((value) => value.fulfilment !== "delivery" || Boolean(value.deliveryAddress?.trim()), {
    message: "Enter the delivery address",
    path: ["deliveryAddress"],
  })
  .refine((value) => value.fulfilment !== "delivery" || value.deliveryZoneId !== null, {
    message: "Choose a delivery area",
    path: ["deliveryZoneId"],
  })
  /*
    The two rules migration 0015 could not write as a table CHECK, enforced at
    the boundary instead. There is no counter on a delivery: paying on collection
    requires something to collect.
  */
  .refine((value) => value.paymentTiming !== "on_collection" || value.fulfilment === "pickup", {
    message: "Paying in the shop is only available when you collect your order",
    path: ["paymentTiming"],
  })
  .refine((value) => value.preferredPickupLocal === null || value.fulfilment === "pickup", {
    message: "A collection time only applies to an order you are collecting",
    path: ["preferredPickupLocal"],
  })
  /*
    Cash and the POS terminal only exist at the counter. Someone paying before
    they arrive is making a transfer, whatever they meant to select — and an
    order that claims otherwise would send the shop looking for cash nobody
    brought.
  */
  .refine(
    (value) =>
      value.paymentTiming === "on_collection" || value.preferredPaymentMethod === "bank_transfer",
    {
      message: "Cash and card are only available when you pay in the shop",
      path: ["preferredPaymentMethod"],
    },
  );

/** What a staff member records when they take money over the counter. */
export const counterPaymentSchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(PAYMENT_METHODS),
  // What they can point at later: a POS terminal's stub number, a transfer's
  // narration. Never the customer's card or account number.
  note: z.string().trim().max(500).nullable().default(null),
});

export const orderTrackingSchema = z.object({
  reference: z.string().trim().min(1, "Enter your order reference").max(40),
  phone: phoneSchema,
});

export const proofUploadStartSchema = z.object({
  orderId: z.string().uuid(),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
});

export const proofUploadFinaliseSchema = z.object({
  uploadId: z.string().uuid(),
});

export const proofDecisionSchema = z.object({
  proofId: z.string().uuid(),
  note: z.string().trim().max(500).nullable().default(null),
});

export const proofRejectionSchema = z.object({
  proofId: z.string().uuid(),
  reason: z.string().trim().min(1, "Say why, so the customer can fix it").max(500),
});

/**
 * Reviews. No account field and no sign-in requirement — per Q9 and ADR 0005,
 * anyone may review and everything is held for approval.
 */
export const reviewSubmissionSchema = z.object({
  productId: z.string().uuid(),
  authorName: z.string().trim().min(1, "Required").max(120),
  authorEmail: z.string().trim().email().max(320).nullable().default(null),
  rating: z.coerce.number().int().min(1, "Choose a rating").max(5),
  title: z.string().trim().max(160).nullable().default(null),
  body: z.string().trim().min(1, "Tell us what you thought").max(4000),
});

export const reviewModerationSchema = z.object({
  reviewId: z.string().uuid(),
  reason: z.string().trim().max(500).nullable().default(null),
});

export const contactRequestSchema = z
  .object({
    name: z.string().trim().min(1, "Required").max(200),
    email: z.string().trim().email().max(320).or(z.literal("")).nullable().default(null),
    phone: z.string().trim().max(40).or(z.literal("")).nullable().default(null),
    subject: z.string().trim().max(200).nullable().default(null),
    message: z.string().trim().min(1, "Tell us how we can help").max(4000),
    orderReference: z.string().trim().max(40).nullable().default(null),
  })
  .refine((value) => Boolean(value.email?.trim()) || Boolean(value.phone?.trim()), {
    message: "Leave an email address or a WhatsApp number so we can reply",
    path: ["email"],
  });

export const orderStatusChangeSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum([
    "awaiting_payment",
    "proof_submitted",
    "payment_confirmed",
    "preparing",
    "ready_for_pickup",
    "dispatched",
    "completed",
    "cancelled",
  ]),
  reason: z.string().trim().max(500).nullable().default(null),
});

export const contactStatusSchema = z.object({
  id: z.string().uuid(),
  expectedStatus: z.enum(CONTACT_STATUSES),
  status: z.enum(CONTACT_STATUSES),
  note: z.string().trim().max(1000).nullable().default(null),
});
