import { staticSocialMetadata } from "@/lib/social-pages";
import type { Metadata } from "next";
import { absoluteUrl } from "@/lib/seo";
import { DEVICE_SWAP_PATH } from "@/lib/store-nav";
import { ShareDeviceSwap } from "@/components/share-device-swap";
import { DeviceSwapForm } from "./device-swap-form";

export const metadata: Metadata = {
  title: "Device Swap Enquiry",
  description: "Tell Pouch Villa about the smartphone, tablet or laptop you want to swap.",
  alternates: { canonical: DEVICE_SWAP_PATH },
};

export default function DeviceSwapPage() {
  return (
    <section className="section-space">
      <div className="container-shell">
        <div className="mx-auto max-w-2xl">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="section-title">Device Swap Enquiry</h1>
              <p className="mt-2 text-sm text-(--pv-muted)">
                Tell us about the device you want to swap.
              </p>
            </div>
            <ShareDeviceSwap url={absoluteUrl(DEVICE_SWAP_PATH)} />
          </div>
          <DeviceSwapForm />
        </div>
      </div>
    </section>
  );
}
