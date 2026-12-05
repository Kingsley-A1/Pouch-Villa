import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_SWAP_CHECKS } from "@pv/backend/domain/device-swap";

const { after, submit, sendOperationsEmail } = vi.hoisted(() => ({
  after: vi.fn<(task: () => Promise<void>) => void>(),
  submit: vi.fn(),
  sendOperationsEmail: vi.fn(),
}));
vi.mock("next/server", () => ({ after }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@pv/backend/services/contact", () => ({ submitDeviceSwapEnquiry: submit }));
vi.mock("@pv/backend/services/email", () => ({ sendOperationsEmail }));

import { POST } from "@/app/api/v1/device-swap-enquiries/route";

const enquiry = {
  name: "Private Customer Name",
  phone: "08012345678",
  deviceType: "tablet",
  model: "Test Tablet",
  checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, "no"])),
  notes: "Private condition notes",
};

function request(body = enquiry) {
  return new Request("https://example.test/api/v1/device-swap-enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify(body),
  });
}

describe("device swap enquiry API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendOperationsEmail.mockResolvedValue(undefined);
  });

  it("confirms a guest enquiry before sending a staff alert without customer data", async () => {
    submit.mockResolvedValue({ replayed: false });
    const response = await POST(request());
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, data: { message: "Enquiry received." } });
    expect(sendOperationsEmail).not.toHaveBeenCalled();
    const task = after.mock.calls[0]?.[0];
    expect(task).toBeDefined();
    await task?.();
    expect(sendOperationsEmail).toHaveBeenCalledOnce();
    const alert = JSON.stringify(sendOperationsEmail.mock.calls);
    for (const privateField of [enquiry.name, enquiry.phone, enquiry.model, enquiry.notes]) {
      expect(alert).not.toContain(privateField);
    }
    expect(alert).toContain("/admin/contact?kind=device-swap");
  });

  it("does not alert twice and rejects incomplete checklists", async () => {
    submit.mockResolvedValue({ replayed: true });
    expect((await POST(request())).status).toBe(200);
    expect(after).not.toHaveBeenCalled();
    expect((await POST(request({ ...enquiry, checks: { wifi: "yes" } }))).status).toBe(422);
    expect(submit).toHaveBeenCalledOnce();
  });
});
