import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContactAdminPage from "@/app/admin/(protected)/contact/page";
import { EnquiryInbox } from "@/app/admin/(protected)/contact/enquiry-inbox";
import DeviceSwapsAdminPage from "@/app/admin/(protected)/device-swaps/page";
import { NAV_SECTIONS } from "@/app/admin/(protected)/nav-sections";

const { requirePermission, listContactRequests } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  listContactRequests: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(href);
  },
}));
vi.mock("@/server/session", () => ({ requirePermission }));
vi.mock("@pv/backend/services/contact", () => ({ listContactRequests }));
vi.mock("@/components/admin/saved-views", () => ({ SavedViews: () => null }));

const before = "00000000-0000-4000-8000-000000000001";
const filters = { status: "in_progress", before };

beforeEach(() => {
  vi.resetAllMocks();
  listContactRequests.mockResolvedValue([]);
});
afterEach(cleanup);

describe("admin device swaps", () => {
  it("offers the nav entry under the existing enquiries permission", async () => {
    expect(NAV_SECTIONS).toContainEqual({
      href: "/admin/device-swaps",
      label: "Device Swaps",
      permission: "enquiry.manage",
    });
    requirePermission.mockRejectedValueOnce(new Error("Access denied"));

    await expect(DeviceSwapsAdminPage({ searchParams: Promise.resolve(filters) })).rejects.toThrow(
      "Access denied",
    );
    expect(requirePermission).toHaveBeenCalledWith("enquiry.manage");
    expect(listContactRequests).not.toHaveBeenCalled();
  });

  it("uses a swap-only inbox and keeps its filters on the dedicated route", async () => {
    const page = await DeviceSwapsAdminPage({ searchParams: Promise.resolve(filters) });
    expect(page).toMatchObject({ type: EnquiryInbox, props: { filters, swapsOnly: true } });

    render(await EnquiryInbox(page.props));
    expect(listContactRequests).toHaveBeenCalledWith({
      ...filters,
      swapsOnly: true,
      limit: 51,
    });
    expect(screen.getByRole("heading", { name: "Device Swaps" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Closed" })).toHaveAttribute(
      "href",
      "/admin/device-swaps?status=closed",
    );
    expect(screen.getByRole("link", { name: "Newest enquiries" })).toHaveAttribute(
      "href",
      "/admin/device-swaps?status=in_progress",
    );
  });

  it("preserves status and pagination when following an older bookmark", async () => {
    await expect(
      ContactAdminPage({ searchParams: Promise.resolve({ ...filters, kind: "device-swap" }) }),
    ).rejects.toThrow(`/admin/device-swaps?status=in_progress&before=${before}`);
    expect(requirePermission).toHaveBeenCalledWith("enquiry.manage");
    expect(listContactRequests).not.toHaveBeenCalled();
  });
});
