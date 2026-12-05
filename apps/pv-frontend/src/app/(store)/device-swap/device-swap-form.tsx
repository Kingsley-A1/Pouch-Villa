"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import {
  ArrowsLeftRight,
  DeviceMobile,
  DeviceTablet,
  DownloadSimple,
  Laptop,
  ThumbsUp,
} from "@phosphor-icons/react";
import {
  DEVICE_SWAP_ANSWERS,
  DEVICE_SWAP_CHECKS,
  DEVICE_SWAP_PDF_FILENAME,
  DEVICE_SWAP_TYPES,
  deviceSwapEnquirySchema,
} from "@pv/backend/domain/device-swap";
import type { ApiResult } from "@/server/api";

const icons = { smartphone: DeviceMobile, tablet: DeviceTablet, laptop: Laptop };
const sendError = "We couldn’t send your enquiry. Please try again.";
const downloadError = "We couldn’t download your PDF. Please try again.";
const checkColumns =
  "grid min-w-0 grid-cols-[minmax(0,1fr)_repeat(4,2.75rem)] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_repeat(4,4rem)]";

export function DeviceSwapForm() {
  const [pending, setPending] = useState<"send" | "download" | null>(null);
  const [submittedBody, setSubmittedBody] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const focusConfirmation = useCallback((confirmation: HTMLDivElement | null) => {
    confirmation?.focus();
  }, []);

  async function downloadCopy(body: string) {
    if (pending) return;
    setError(null);
    setPending("download");
    try {
      await downloadEnquiry(body);
    } catch {
      setError(downloadError);
    } finally {
      setPending(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submittedBody !== null) return;

    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action =
      submitter instanceof HTMLButtonElement && submitter.value === "download"
        ? "download"
        : "send";
    const form = new FormData(event.currentTarget);
    const battery = form.get("batteryHealth");
    const parsed = deviceSwapEnquirySchema.safeParse({
      deviceType: form.get("deviceType"),
      name: form.get("name"),
      phone: form.get("phone"),
      model: form.get("model"),
      desiredDevice: form.get("desiredDevice") ?? undefined,
      checks: Object.fromEntries(DEVICE_SWAP_CHECKS.map(({ id }) => [id, form.get(id)])),
      batteryHealth: typeof battery === "string" && battery !== "" ? Number(battery) : null,
      notes: form.get("notes"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your answers and try again.");
      return;
    }

    const body = JSON.stringify(parsed.data);
    if (action === "download") {
      await downloadCopy(body);
      return;
    }

    setError(null);
    setPending("send");
    try {
      if (attempt.current?.body !== body) {
        attempt.current = { body, key: crypto.randomUUID() };
      }
      const response = await fetch("/api/v1/device-swap-enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": attempt.current.key,
        },
        body,
      });
      const result: ApiResult<{ message: string }> = await response.json();
      if (response.ok && result.ok) setSubmittedBody(body);
      else if (!result.ok && result.error.code === "rate_limited") setError(result.error.message);
      else setError(sendError);
    } catch {
      setError(sendError);
    } finally {
      setPending(null);
    }
  }

  if (submittedBody !== null) {
    return (
      <div className="card-surface px-5 py-9 text-center sm:p-10">
        <div role="status" tabIndex={-1} ref={focusConfirmation}>
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-(--pv-wash) text-(--pv-red)">
            <ThumbsUp size={34} weight="fill" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-bold">Enquiry received!</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-(--pv-muted)">
            You’re one step closer to your next device. We’ll reach out by phone or WhatsApp to talk
            through your swap.
          </p>
        </div>
        <button
          type="button"
          className="button-secondary mt-5"
          disabled={pending !== null}
          onClick={() => void downloadCopy(submittedBody)}
        >
          <DownloadSimple size={18} aria-hidden="true" />
          {pending === "download" ? "Preparing PDF…" : "Download PDF"}
        </button>
        {error ? (
          <p className="mt-3 text-sm text-(--pv-danger)" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form
      method="post"
      onSubmit={submit}
      aria-busy={pending !== null}
      className="card-surface px-2 py-4 sm:p-6"
    >
      <fieldset disabled={pending !== null} className="grid min-w-0 gap-5">
        <div className="grid min-w-0 gap-4 px-2 sm:px-0">
          <fieldset className="min-w-0">
            <legend className="label">Device type</legend>
            <div className="grid grid-cols-3 gap-2">
              {DEVICE_SWAP_TYPES.map(({ id, label }) => {
                const Icon = icons[id];
                return (
                  <label key={id} className="relative min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
                      name="deviceType"
                      value={id}
                      required
                    />
                    <span className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-(--pv-line) px-1 text-xs font-semibold peer-checked:border-(--pv-red) peer-checked:bg-(--pv-red) peer-checked:text-(--pv-on-brand) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--pv-focus) sm:gap-2 sm:text-sm">
                      <Icon
                        size={17}
                        aria-hidden="true"
                        className="hidden shrink-0 min-[360px]:block"
                      />
                      {label}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label>
            <span className="label">Customer name</span>
            <input name="name" className="field" required maxLength={200} autoComplete="name" />
          </label>
          <label>
            <span className="label">Phone/WhatsApp</span>
            <input
              name="phone"
              className="field"
              type="tel"
              required
              maxLength={40}
              autoComplete="tel"
            />
          </label>
          <label>
            <span className="label">Your Current Device</span>
            <input name="model" className="field" required maxLength={120} />
          </label>
          <label>
            <span className="label">Device you want to swap to (optional)</span>
            <input name="desiredDevice" className="field" maxLength={120} />
          </label>
        </div>

        <section aria-labelledby="condition-checklist">
          <h2 id="condition-checklist" className="px-2 text-base font-bold sm:px-0">
            Condition checklist
          </h2>
          <div
            aria-hidden="true"
            className={`${checkColumns} mt-2 px-1 text-center text-xs font-semibold text-(--pv-muted)`}
          >
            <span />
            <span>Yes</span>
            <span>No</span>
            <span>Not sure</span>
            <span>N/A</span>
          </div>
          <div className="mt-2 border-y border-(--pv-line)">
            {DEVICE_SWAP_CHECKS.map(({ id, label }) => (
              <fieldset key={id} className="min-w-0 border-b border-(--pv-line) last:border-b-0">
                <legend className="sr-only">{label}</legend>
                <div className={`${checkColumns} px-1`}>
                  <span aria-hidden="true" className="py-2 pr-1 text-sm leading-5 break-words">
                    {label}
                  </span>
                  {DEVICE_SWAP_ANSWERS.map((answer) => (
                    <label
                      key={answer.id}
                      className="relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center"
                    >
                      <input
                        type="radio"
                        name={id}
                        value={answer.id}
                        aria-label={answer.label}
                        required
                        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
                      />
                      <span
                        aria-hidden="true"
                        className="size-5 rounded-full border-[1.5px] border-(--pv-muted) peer-checked:border-(--pv-red) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--pv-focus)"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute size-[0.625rem] rounded-full bg-(--pv-red) opacity-0 peer-checked:opacity-100 forced-colors:bg-[Highlight] forced-colors:[forced-color-adjust:none]"
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </section>

        <div className="grid gap-4 px-2 sm:px-0">
          <label className="block max-w-52">
            <span className="label">Battery health (%)</span>
            <input
              name="batteryHealth"
              className="field"
              type="number"
              inputMode="numeric"
              min="0"
              max="100"
              step="1"
            />
          </label>
          <label>
            <span className="label">Notes (optional)</span>
            <textarea name="notes" className="field" rows={3} maxLength={2000} />
          </label>
          {error ? (
            <p className="text-sm text-(--pv-danger)" role="alert">
              {error}
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="submit" value="send" className="button-primary w-full">
              <ArrowsLeftRight size={18} aria-hidden="true" />
              {pending === "send" ? "Sending…" : "Send enquiry"}
            </button>
            <button type="submit" value="download" className="button-secondary w-full">
              <DownloadSimple size={18} aria-hidden="true" />
              {pending === "download" ? "Preparing PDF…" : "Download PDF"}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

async function downloadEnquiry(body: string) {
  const response = await fetch("/api/v1/device-swap-enquiries/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!response.ok || response.headers.get("Content-Type") !== "application/pdf") {
    throw new Error("The enquiry PDF could not be downloaded.");
  }

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = DEVICE_SWAP_PDF_FILENAME;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
