// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEVICE_SWAP_CHECKS,
  DEVICE_SWAP_PDF_FILENAME,
  deviceSwapEnquirySchema,
} from "@pv/backend/domain/device-swap";
import { assertPhone } from "@pv/backend/domain/phone";
import { GET } from "@/app/api/v1/admin/device-swap-enquiries/[enquiryId]/pdf/route";
import { POST } from "@/app/api/v1/device-swap-enquiries/pdf/route";

const { getContactRequest, getStaffPrincipal, staffHasPermission } = vi.hoisted(() => ({
  getContactRequest: vi.fn(),
  getStaffPrincipal: vi.fn(),
  staffHasPermission: vi.fn(),
}));

vi.mock("@pv/backend/services/contact", () => ({ getContactRequest }));
vi.mock("@pv/backend/services/roles", () => ({ staffHasPermission }));
vi.mock("@/server/session", () => ({ getStaffPrincipal }));

const draft = deviceSwapEnquirySchema.parse({
  deviceType: "tablet",
  name: "Test Customer",
  phone: "08012345678",
  model: "Test tablet",
  checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, "yes"])),
});
const enquiryId = "00000000-0000-4000-8000-000000000001";
const params = { params: Promise.resolve({ enquiryId }) };
const staffRequest = new Request(
  `https://shop.test/api/v1/admin/device-swap-enquiries/${enquiryId}/pdf`,
);

function draftRequest(input: unknown) {
  return new Request("https://shop.test/api/v1/device-swap-enquiries/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

async function expectPdf(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("application/pdf");
  expect(response.headers.get("Content-Disposition")).toBe(
    `attachment; filename="${DEVICE_SWAP_PDF_FILENAME}"`,
  );
  expect(response.headers.get("Cache-Control")).toBe("no-store, private");
  expect(
    Buffer.from(await response.arrayBuffer())
      .subarray(0, 5)
      .toString(),
  ).toBe("%PDF-");
}

beforeEach(() => {
  vi.resetAllMocks();
  getStaffPrincipal.mockResolvedValue(null);
  staffHasPermission.mockResolvedValue(false);
  getContactRequest.mockResolvedValue(null);
});

describe("device swap PDF downloads", () => {
  it("lets a guest download their draft without reading saved enquiries", async () => {
    await expectPdf(await POST(draftRequest(draft)));
    expect(getContactRequest).not.toHaveBeenCalled();
    expect(getStaffPrincipal).not.toHaveBeenCalled();
  });

  it("rejects an incomplete draft", async () => {
    expect((await POST(draftRequest({ name: "Test Customer" }))).status).toBe(422);
  });

  it("checks permission before looking up a saved enquiry", async () => {
    expect((await GET(staffRequest, params)).status).toBe(404);
    getStaffPrincipal.mockResolvedValue({ staffId: "staff-1" });
    expect((await GET(staffRequest, params)).status).toBe(404);
    expect(staffHasPermission).toHaveBeenCalledWith("staff-1", "enquiry.manage");
    expect(getContactRequest).not.toHaveBeenCalled();
  });

  it("serves a submitted PDF only for a device swap enquiry", async () => {
    getStaffPrincipal.mockResolvedValue({ staffId: "staff-1" });
    staffHasPermission.mockResolvedValue(true);
    const { name, phone, ...deviceSwap } = draft;
    getContactRequest.mockResolvedValue({
      name,
      phone: assertPhone(phone),
      deviceSwap: null,
      message: "Sample notes",
      submittedAt: new Date("2026-12-05T16:00:00.000Z"),
    });
    expect((await GET(staffRequest, params)).status).toBe(404);

    getContactRequest.mockResolvedValue({
      name,
      phone: assertPhone(phone),
      deviceSwap,
      message: "Sample notes",
      submittedAt: new Date("2026-12-05T16:00:00.000Z"),
    });
    await expectPdf(await GET(staffRequest, params));
    expect(getContactRequest).toHaveBeenCalledWith(enquiryId);
  });
});
