import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, recordAudit } = vi.hoisted(() => ({ query: vi.fn(), recordAudit: vi.fn() }));
vi.mock("../src/db/transaction", () => ({
  withTransaction: (work: (transaction: { query: typeof query }) => unknown) => work({ query }),
}));
vi.mock("../src/services/audit", () => ({ recordAudit }));
vi.mock("../src/services/admin-search-index", () => ({ syncAdminSearchDocument: vi.fn() }));

import { setContactStatus, softDeleteContactRequest } from "../src/services/contact";

const actor = { staffId: "test-staff" };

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
