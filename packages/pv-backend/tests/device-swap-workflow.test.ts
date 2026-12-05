import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_SWAP_CHECKS, deviceSwapEnquirySchema } from "../src/domain/device-swap";
import { assertPhone } from "../src/domain/phone";

const { query, recordAudit } = vi.hoisted(() => ({ query: vi.fn(), recordAudit: vi.fn() }));
vi.mock("../src/db/transaction", () => ({
  withTransaction: (work: (transaction: { query: typeof query }) => unknown) => work({ query }),
}));
vi.mock("../src/services/audit", () => ({ recordAudit }));
vi.mock("../src/services/admin-search-index", () => ({ syncAdminSearchDocument: vi.fn() }));

import {
  setContactStatus,
  softDeleteContactRequest,
  submitDeviceSwapEnquiry,
} from "../src/services/contact";

const actor = { staffId: "test-staff" };

describe("device swap enquiry retries", () => {
  beforeEach(() => vi.resetAllMocks());

  it("replays a pre-update submission when the new field is blank", async () => {
    const input = deviceSwapEnquirySchema.parse({
      name: "Test Customer",
      phone: "08012345678",
      deviceType: "laptop",
      model: "Test laptop",
      desiredDevice: " ",
      checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, "unsure"])),
    });
    const legacyHash = createHash("sha256")
      .update(
        JSON.stringify([
          input.name,
          assertPhone(input.phone),
          input.deviceType,
          input.model,
          DEVICE_SWAP_CHECKS.map(({ id }) => input.checks[id]),
          null,
          "",
        ]),
      )
      .digest("hex");
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [{ request_hash: legacyHash }],
    });

    await expect(submitDeviceSwapEnquiry(input, "test-key", {})).resolves.toEqual({
      replayed: true,
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("writes the requested device alongside the current one", async () => {
    const input = deviceSwapEnquirySchema.parse({
      name: "Test Customer",
      phone: "08012345678",
      deviceType: "laptop",
      model: "Test laptop",
      desiredDevice: " Test tablet ",
      checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, "unsure"])),
    });
    query
      .mockResolvedValueOnce({ rows: [{ key: "test-key" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: "new-enquiry" }] })
      .mockResolvedValue({ rows: [] });

    await expect(submitDeviceSwapEnquiry(input, "test-key", {})).resolves.toEqual({
      replayed: false,
    });
    expect(query.mock.calls[2]?.[0]).toContain("INSERT INTO contact_request");
    expect(query.mock.calls[2]?.[1]?.[7]).toMatchObject({
      model: "Test laptop",
      desiredDevice: "Test tablet",
    });
  });
});

describe("device swap inbox status updates", () => {
  beforeEach(() => vi.resetAllMocks());

  it("preserves the status and note when a staff member submits a stale card", async () => {
    query.mockResolvedValueOnce({ rows: [{ status: "closed" }] });
    await expect(setContactStatus("swap", "new", "in_progress", actor, "Old note")).rejects.toThrow(
      "This enquiry has changed",
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("only applies status changes to active enquiries", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await expect(setContactStatus("swap", "new", "in_progress", actor)).rejects.toThrow(
      "That enquiry was not found",
    );
    expect(query.mock.calls[0]?.[0]).toContain("deleted_at IS NULL");
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("rejects steps that skip the inbox workflow", async () => {
    await expect(setContactStatus("swap", "new", "closed", actor)).rejects.toThrow(
      "That status change is not available",
    );
    expect(query).not.toHaveBeenCalled();
  });

  it("treats a repeat removal as a no-op", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await softDeleteContactRequest("swap", "Removed by staff", actor);
    expect(query.mock.calls[0]?.[0]).toContain("deleted_at IS NULL");
    expect(recordAudit).not.toHaveBeenCalled();
  });
});
