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
    fillEnquiry();

    fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(RETRY_ERROR);
    expect(screen.getByLabelText("Your Current Device")).toHaveValue("Test laptop");
    expect(screen.getByLabelText(/Device you want to swap to/i)).toHaveValue("Test tablet");
    expect(screen.getByRole("radio", { name: "Laptop" })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Enquiry received");
    expect(screen.getByRole("status")).toHaveFocus();
    await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(2));
    const [first, second] = fetchApi.mock.calls;
    expect(first).toEqual(second);
    expect(JSON.parse(first?.[1].body)).toMatchObject({
      model: "Test laptop",
      desiredDevice: "Test tablet",
      batteryHealth: null,
    });
    expect(fetchApi).toHaveBeenCalledWith(
      "/api/v1/device-swap-enquiries",
      expect.objectContaining({
        body: expect.stringContaining('"batteryHealth":null'),
      }),
    );
  });

  it("downloads a PDF without sending or clearing the enquiry", async () => {
    const fetchApi = vi
      .fn()
      .mockResolvedValue(new Response("%PDF-", { headers: { "Content-Type": "application/pdf" } }));
    vi.stubGlobal("fetch", fetchApi);
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      fillEnquiry();
      fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(fetchApi).toHaveBeenCalledExactlyOnceWith(
        "/api/v1/device-swap-enquiries/pdf",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"desiredDevice":"Test tablet"'),
        }),
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Your Current Device")).toHaveValue("Test laptop");
    } finally {
      download.mockRestore();
    }
  });

  it("downloads the submitted answers from the confirmation, even after a download fails", async () => {
    const fetchApi = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ok: true, data: { message: "Enquiry received." } }))
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce(
        new Response("%PDF-", { headers: { "Content-Type": "application/pdf" } }),
      );
    vi.stubGlobal("fetch", fetchApi);
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      fillEnquiry();
      fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));
      expect(await screen.findByRole("status")).toHaveTextContent("Enquiry received!");

      const button = screen.getByRole("button", { name: "Download PDF" });
      fireEvent.click(button);
      expect(await screen.findByRole("alert")).toHaveTextContent("We couldn’t download your PDF.");
      expect(screen.getByRole("status")).toHaveTextContent("Enquiry received!");

      fireEvent.click(button);
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      const [submission, firstDownload, retry] = fetchApi.mock.calls;
      expect(submission?.[0]).toBe("/api/v1/device-swap-enquiries");
      expect(firstDownload).toEqual([
        "/api/v1/device-swap-enquiries/pdf",
        expect.objectContaining({ body: submission?.[1].body }),
      ]);
      expect(retry).toEqual(firstDownload);
      expect(fetchApi).toHaveBeenCalledTimes(3);
    } finally {
      download.mockRestore();
    }
  });
});

function fillEnquiry() {
  render(<DeviceSwapForm />);
  fireEvent.click(screen.getByRole("radio", { name: "Laptop" }));
  fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Test Customer" } });
  fireEvent.change(screen.getByLabelText("Phone/WhatsApp"), { target: { value: "08012345678" } });
  fireEvent.change(screen.getByLabelText("Your Current Device"), {
    target: { value: "Test laptop" },
  });
  fireEvent.change(screen.getByLabelText(/Device you want to swap to/i), {
    target: { value: "Test tablet" },
  });
  for (const check of DEVICE_SWAP_CHECKS) {
    fireEvent.click(
      within(screen.getByRole("group", { name: check.label })).getByRole("radio", {
        name: "Not sure",
      }),
    );
  }
}
