import { createHash } from "node:crypto";
import { query, queryOne, type Queryable } from "../db/client";
import {
  DEVICE_SWAP_CHECKS,
  type DeviceSwapDetails,
  type DeviceSwapEnquiry,
} from "../domain/device-swap";
import { withTransaction } from "../db/transaction";
import { NEXT_CONTACT_STATUS, type ContactStatus } from "../domain/contact-status";
import { assertPhone, normalisePhone } from "../domain/phone";
import { normaliseOrderReference } from "../domain/reference";
import { recordAudit } from "./audit";
import { syncAdminSearchDocument } from "./admin-search-index";
import { assertWithinRateLimit, recordRateLimitHits, type RateLimitBucket } from "./rate-limit";

/**
 * Contact requests — scope item 12, and admin page 07.
 *
 * The prototype's "Contact" was a WhatsApp message preview that deliberately
 * sent nothing. This actually records the enquiry, so a staff member can see it,
 * answer it, and close it.
 *
 * At least one of email or phone is required, enforced by a database constraint
 * as well as here: an enquiry nobody can reply to is not an enquiry.
 */

export class UnreachableEnquiryError extends Error {
  constructor() {
    super("Leave an email address or a WhatsApp number so we can reply.");
    this.name = "UnreachableEnquiryError";
  }
}

export class EnquiryNotFoundError extends Error {
  constructor() {
    super("That enquiry was not found.");
    this.name = "EnquiryNotFoundError";
  }
}

export class EnquiryStatusConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnquiryStatusConflictError";
  }
}

export type SubmitContactInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  subject?: string | null;
  message: string;
  orderReference?: string | null;
};

export async function submitContactRequest(
  input: SubmitContactInput,
  context: { ip?: string | undefined; requestId?: string | undefined } = {},
): Promise<{ enquiryId: string }> {
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone ? normalisePhone(input.phone) : null;
  if (email === null && phone === null) throw new UnreachableEnquiryError();

  const subjects = [context.ip, email ?? phone];
  await assertWithinRateLimit("contact.submit", subjects);

  return withTransaction(async (tx) => {
    const enquiryId = await insertEnquiry(
      tx,
      {
        name: input.name.trim(),
        email,
        phone,
        subject: input.subject?.trim() || null,
        message: input.message.trim(),
        orderReference: input.orderReference ? normaliseOrderReference(input.orderReference) : null,
        deviceSwap: null,
      },
      context,
      "contact.submit",
      subjects,
    );
    return { enquiryId };
  });
}

type EnquiryContext = { ip?: string | undefined; requestId?: string | undefined };
type EnquiryFields = Pick<
  ContactRequest,
  "name" | "email" | "phone" | "subject" | "message" | "orderReference" | "deviceSwap"
>;

async function insertEnquiry(
  tx: Queryable,
  enquiry: EnquiryFields,
  context: EnquiryContext,
  bucket: RateLimitBucket,
  subjects: readonly (string | null | undefined)[],
): Promise<string> {
  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO contact_request
        (name, email, phone, subject, message, order_reference, submitted_ip, device_swap)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id`,
    [
      enquiry.name,
      enquiry.email,
      enquiry.phone,
      enquiry.subject,
      enquiry.message,
      enquiry.orderReference,
      context.ip ?? null,
      enquiry.deviceSwap,
    ],
  );
  const row = inserted.rows[0];
  if (row === undefined) throw new Error("Enquiry insert returned no row.");

  await recordRateLimitHits(bucket, subjects, tx);
  await recordAudit(tx, {
    actorType: "system",
    action: "contact.submitted",
    entityType: "contact_request",
    entityId: row.id,
    after: {
      hasEmail: enquiry.email !== null,
      hasPhone: enquiry.phone !== null,
      reference: enquiry.orderReference,
      ...(enquiry.deviceSwap === null ? {} : { kind: "device_swap" }),
    },
    requestId: context.requestId,
    ip: context.ip,
  });
  await syncAdminSearchDocument(tx, "enquiry", row.id);
  return row.id;
}

const SWAP_SCOPE = "device_swap.submit";

export class DeviceSwapConflictError extends Error {
  constructor() {
    super("This submission key was already used for a different enquiry.");
    this.name = "DeviceSwapConflictError";
  }
}

export async function submitDeviceSwapEnquiry(
  input: DeviceSwapEnquiry,
  submissionKey: string,
  context: EnquiryContext,
): Promise<{ replayed: boolean }> {
  const phone = assertPhone(input.phone);
  const notes = input.notes ?? "";
  const { deviceType, model, desiredDevice, checks, batteryHealth } = input;
  const details: DeviceSwapDetails = {
    deviceType,
    model,
    checks,
    batteryHealth,
    ...(desiredDevice ? { desiredDevice } : {}),
  };
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify([
        input.name,
        phone,
        deviceType,
        model,
        DEVICE_SWAP_CHECKS.map(({ id }) => checks[id]),
        batteryHealth,
        notes,
        // Keep the same hash when replaying enquiries from before this field existed.
        ...(desiredDevice ? [desiredDevice] : []),
      ]),
    )
    .digest("hex");
  const subjects = [context.ip, createHash("sha256").update(phone).digest("hex")];

  return withTransaction(async (tx) => {
    const claimed = await tx.query(
      `INSERT INTO idempotency_key (scope, key, request_hash)
        VALUES ($1, $2, $3)
        ON CONFLICT (scope, key) DO NOTHING
        RETURNING key`,
      [SWAP_SCOPE, submissionKey, requestHash],
    );
    if (claimed.rows.length === 0) {
      const prior = await tx.query<{ request_hash: string }>(
        "SELECT request_hash FROM idempotency_key WHERE scope = $1 AND key = $2",
        [SWAP_SCOPE, submissionKey],
      );
      if (prior.rows[0]?.request_hash !== requestHash) throw new DeviceSwapConflictError();
      return { replayed: true };
    }

    await assertWithinRateLimit(SWAP_SCOPE, subjects, tx);
    const enquiryId = await insertEnquiry(
      tx,
      {
        name: input.name,
        email: null,
        phone,
        subject: "Device swap enquiry",
        message: notes,
        orderReference: null,
        deviceSwap: details,
      },
      context,
      SWAP_SCOPE,
      subjects,
    );
    await tx.query("UPDATE idempotency_key SET result_id = $3 WHERE scope = $1 AND key = $2", [
      SWAP_SCOPE,
      submissionKey,
      enquiryId,
    ]);
    return { replayed: false };
  });
}

export type ContactRequest = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  subject: string | null;
  message: string;
  orderReference: string | null;
  status: ContactStatus;
  submittedAt: Date;
  handledAt: Date | null;
  staffNote: string | null;
  deviceSwap: DeviceSwapDetails | null;
};

type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  subject: string | null;
  message: string;
  order_reference: string | null;
  status: ContactStatus;
  submitted_at: Date;
  handled_at: Date | null;
  staff_note: string | null;
  device_swap: DeviceSwapDetails | null;
};

function toContactRequest(row: ContactRow): ContactRequest {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    subject: row.subject,
    message: row.message,
    orderReference: row.order_reference,
    status: row.status,
    submittedAt: row.submitted_at,
    handledAt: row.handled_at,
    staffNote: row.staff_note,
    deviceSwap: row.device_swap,
  };
}

const CONTACT_COLUMNS = `id, name, email, phone, subject, message, order_reference, status,
                         submitted_at, handled_at, staff_note, device_swap`;

export async function listContactRequests(
  filters: { status?: ContactStatus; swapsOnly?: boolean; before?: string; limit?: number } = {},
): Promise<ContactRequest[]> {
  const conditions = ["deleted_at IS NULL"];
  const values: unknown[] = [];
  if (filters.status) {
    values.push(filters.status);
    conditions.push(`status = $${values.length}`);
  }
  if (filters.swapsOnly) conditions.push("device_swap IS NOT NULL");
  if (filters.before) {
    values.push(filters.before);
    conditions.push(
      `(submitted_at, id) < (SELECT submitted_at, id FROM contact_request WHERE id = $${values.length})`,
    );
  }
  values.push(filters.limit ?? 100);

  const rows = await query<ContactRow>(
    `SELECT ${CONTACT_COLUMNS} FROM contact_request
      WHERE ${conditions.join(" AND ")}
      ORDER BY submitted_at DESC, id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows.map(toContactRequest);
}

export async function getContactRequest(id: string): Promise<ContactRequest | null> {
  const row = await queryOne<ContactRow>(
    `SELECT ${CONTACT_COLUMNS} FROM contact_request WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
  return row === null ? null : toContactRequest(row);
}

export async function countNewEnquiries(): Promise<number> {
  const row = await queryOne<{ total: string }>(
    "SELECT count(*)::STRING AS total FROM contact_request WHERE status = 'new' AND deleted_at IS NULL",
  );
  return Number(row?.total ?? 0);
}

export async function setContactStatus(
  id: string,
  expectedStatus: ContactStatus,
  status: ContactStatus,
  actor: { staffId: string },
  note?: string | null,
): Promise<void> {
  if (NEXT_CONTACT_STATUS[expectedStatus] !== status) {
    throw new EnquiryStatusConflictError("That status change is not available.");
  }

  await withTransaction(async (tx) => {
    const {
      rows: [before],
    } = await tx.query<{ status: ContactStatus; staff_note: string | null }>(
      "SELECT status, staff_note FROM contact_request WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    if (!before) throw new EnquiryNotFoundError();
    if (before.status !== expectedStatus) {
      throw new EnquiryStatusConflictError(
        "This enquiry has changed. Refresh the inbox and try again.",
      );
    }

    await tx.query(
      `UPDATE contact_request
          SET status = $2,
              handled_by = $3,
              handled_at = CASE WHEN $2 = 'new' THEN NULL ELSE now() END,
              staff_note = coalesce($4, staff_note)
        WHERE id = $1`,
      [id, status, actor.staffId, note ?? null],
    );
    await recordAudit(tx, {
      actorType: "staff",
      actorId: actor.staffId,
      action: "contact.status_changed",
      entityType: "contact_request",
      entityId: id,
      before: { status: before.status, note: before.staff_note },
      after: { status, note: note ?? before.staff_note },
    });
    await syncAdminSearchDocument(tx, "enquiry", id);
  });
}

export async function softDeleteContactRequest(
  id: string,
  reason: string,
  actor: { staffId: string },
): Promise<void> {
  await withTransaction(async (tx) => {
    const { rows } = await tx.query(
      `UPDATE contact_request
       SET deleted_at = now(), deleted_by = $2, deleted_reason = $3
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id`,
      [id, actor.staffId, reason],
    );
    if (rows.length === 0) return;
    await recordAudit(tx, {
      actorType: "staff",
      actorId: actor.staffId,
      action: "contact.deleted",
      entityType: "contact_request",
      entityId: id,
      after: { reason },
    });
    await syncAdminSearchDocument(tx, "enquiry", id);
  });
}
