import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEVICE_SWAP_CHECKS } from "@pv/backend/domain/device-swap";
import { DeviceSwapForm } from "@/app/(store)/device-swap/device-swap-form";

const RETRY_ERROR = "We couldn’t send your enquiry. Please try again.";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("device swap form", () => {
  it("gives each condition its own labelled radio group", async () => {
    render(
      <main>
        <h1>Device Swap Enquiry</h1>
        <DeviceSwapForm />
      </main>,
    );
    for (const check of DEVICE_SWAP_CHECKS) {
      const group = screen.getByRole("group", { name: check.label });
      expect(within(group).getAllByRole("radio")).toHaveLength(4);
      expect(within(group).getByRole("radio", { name: "Yes" })).not.toBeChecked();
      expect(within(group).getByRole("radio", { name: "Not applicable" })).toBeEnabled();
    }
    const result = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations).toEqual([]);
  });

  it("retains answers after a failed submission and reuses the request key on retry", async () => {
    const fetchApi = vi
      .fn()
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce(Response.json({ ok: true, data: { message: "Enquiry received." } }));
    vi.stubGlobal("fetch", fetchApi);
    render(<DeviceSwapForm />);
    fireEvent.click(screen.getByRole("radio", { name: "Laptop" }));
    fireEvent.change(screen.getByLabelText("Customer name"), {
      target: { value: "Test Customer" },
    });
    fireEvent.change(screen.getByLabelText("Phone/WhatsApp"), { target: { value: "08012345678" } });
    fireEvent.change(screen.getByLabelText("Device model"), { target: { value: "Test laptop" } });
    for (const check of DEVICE_SWAP_CHECKS) {
      fireEvent.click(
        within(screen.getByRole("group", { name: check.label })).getByRole("radio", {
          name: "Not sure",
        }),
      );
    }

    fireEvent.click(screen.getByRole("button", { name: "Submit enquiry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(RETRY_ERROR);
    expect(screen.getByLabelText("Device model")).toHaveValue("Test laptop");
    expect(screen.getByRole("radio", { name: "Laptop" })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Submit enquiry" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Enquiry received");
    await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(2));
    const [first, second] = fetchApi.mock.calls;
    expect(first).toEqual(second);
    expect(fetchApi).toHaveBeenCalledWith(
      "/api/v1/device-swap-enquiries",
      expect.objectContaining({
        body: expect.stringContaining('"batteryHealth":null'),
      }),
    );
  });
});
