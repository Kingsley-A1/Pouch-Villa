import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, query } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { DEVICE_SWAP_CHECKS, deviceSwapEnquirySchema } from "../src/domain/device-swap";
import {
  DeviceSwapConflictError,
  listContactRequests,
  setContactStatus,
  submitContactRequest,
  submitDeviceSwapEnquiry,
} from "../src/services/contact";
import { writableTestDatabaseConfigured } from "./helpers/database";

const describeDb = writableTestDatabaseConfigured() ? describe : describe.skip;

describeDb("device swap enquiries", () => {
  const staffId = randomUUID();
  const name = `Swap Test ${randomUUID()}`;
  const key = randomUUID();
  const phone = `080${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;
  const input = deviceSwapEnquirySchema.parse({
    name,
    phone,
    deviceType: "laptop",
    model: "Test laptop",
    desiredDevice: "Test tablet",
    checks: Object.fromEntries(
      DEVICE_SWAP_CHECKS.map(({ id }) => [id, id === "earpiece" ? "not_applicable" : "unsure"]),
    ),
    batteryHealth: 0,
    notes: "Test notes",
  });

  beforeAll(async () => {
    await migrate();
    await query(
      `INSERT INTO staff (id, email, full_name, role_code, status)
       VALUES ($1, $2, 'Swap Test Employee', 'CEO', 'active')`,
      [staffId, `swap-${staffId}@example.test`],
    );
  }, 120_000);

  afterAll(async () => {
    await query(
      "DELETE FROM admin_search_document WHERE entity_type = 'enquiry' AND entity_id IN (SELECT id::STRING FROM contact_request WHERE name = $1)",
      [name],
    );
    await query(
      "DELETE FROM audit_event WHERE entity_type = 'contact_request' AND entity_id IN (SELECT id::STRING FROM contact_request WHERE name = $1)",
      [name],
    );
    await query("DELETE FROM contact_request WHERE name = $1", [name]);
    await query("DELETE FROM idempotency_key WHERE scope = 'device_swap.submit' AND key = $1", [
      key,
    ]);
    await query("DELETE FROM staff WHERE id = $1", [staffId]);
    await closePool();
  });

  it("stores one guest enquiry across concurrent retries and reuses the staff workflow", async () => {
    const results = await Promise.all([
      submitDeviceSwapEnquiry(input, key, {}),
      submitDeviceSwapEnquiry(input, key, {}),
    ]);
    expect(results.filter((result) => !result.replayed)).toHaveLength(1);
    await expect(
      submitDeviceSwapEnquiry({ ...input, notes: "Edited" }, key, {}),
    ).rejects.toBeInstanceOf(DeviceSwapConflictError);
    await expect(
      submitDeviceSwapEnquiry({ ...input, desiredDevice: "Another tablet" }, key, {}),
    ).rejects.toBeInstanceOf(DeviceSwapConflictError);

    const regular = await submitContactRequest({
      name,
      email: `swap-${staffId}@example.test`,
      message: "General enquiry",
    });
    const inbox = await listContactRequests({ status: "new", swapsOnly: true });
    const swap = inbox.find((entry) => entry.name === name);
    expect(inbox.filter((entry) => entry.name === name)).toHaveLength(1);
    expect(inbox.map(({ id }) => id)).not.toContain(regular.enquiryId);
    expect(swap?.deviceSwap).toEqual({
      deviceType: input.deviceType,
      model: input.model,
      desiredDevice: input.desiredDevice,
      checks: input.checks,
      batteryHealth: 0,
    });
    expect(swap?.message).toBe("Test notes");
    if (!swap) throw new Error("Swap enquiry was not found");

    await setContactStatus(swap.id, "new", "in_progress", { staffId }, "Follow-up started");
    const inProgress = await listContactRequests({ status: "in_progress", swapsOnly: true });
    expect(inProgress.find(({ id }) => id === swap.id)?.staffNote).toBe("Follow-up started");
  });
});
