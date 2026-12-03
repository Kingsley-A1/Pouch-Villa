"use client";

import { useState } from "react";
import { ShareNetwork } from "@phosphor-icons/react";
import { DEVICE_SWAP_PATH } from "@/lib/store-nav";

export function ShareDeviceSwap() {
  const [copied, setCopied] = useState(false);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  async function share() {
    const url = new URL(DEVICE_SWAP_PATH, window.location.origin).href;
    setCopied(false);
    setManualUrl(null);

    if (navigator.share) {
      try {
        await navigator.share({ title: "Pouch Villa Device Swap Enquiry", url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setManualUrl(url);
    }
  }

  return (
    <div className="min-w-0">
      <button type="button" className="button-ghost text-sm" onClick={share}>
        <ShareNetwork size={18} aria-hidden="true" />
        {copied ? "Link copied" : "Share form"}
      </button>
      <span className="sr-only" role="status">
        {copied ? "Form link copied." : ""}
      </span>
      {manualUrl ? (
        <input
          className="field mt-2 text-sm"
          aria-label="Device swap form link"
          value={manualUrl}
          readOnly
          ref={(input) => {
            input?.focus();
            input?.select();
          }}
        />
      ) : null}
    </div>
  );
}
