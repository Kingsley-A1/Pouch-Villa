import { renderDeviceSwapPdf } from "../documents/device-swap-pdf";
import type { DeviceSwapEnquiry } from "../domain/device-swap";
import { assertPhone, formatPhoneLocal } from "../domain/phone";
import { getContactRequest } from "./contact";

export function buildDeviceSwapCustomerCopy(input: DeviceSwapEnquiry): Promise<Uint8Array> {
  return renderDeviceSwapPdf({
    ...input,
    phone: formatPhoneLocal(assertPhone(input.phone)),
    notes: input.notes ?? "",
    submittedAt: null,
  });
}

export async function buildSubmittedDeviceSwap(enquiryId: string): Promise<Uint8Array | null> {
  const enquiry = await getContactRequest(enquiryId);
  if (enquiry?.deviceSwap == null || enquiry.phone === null) return null;

  return renderDeviceSwapPdf({
    ...enquiry.deviceSwap,
    name: enquiry.name,
    phone: formatPhoneLocal(enquiry.phone),
    notes: enquiry.message,
    submittedAt: enquiry.submittedAt,
  });
}
