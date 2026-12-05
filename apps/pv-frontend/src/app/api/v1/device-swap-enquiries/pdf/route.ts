import { DEVICE_SWAP_PDF_FILENAME, deviceSwapEnquirySchema } from "@pv/backend/domain/device-swap";
import { buildDeviceSwapCustomerCopy } from "@pv/backend/services/device-swap-documents";
import { fail, parseJson, toApiError } from "@/server/api";
import { pdfAttachment } from "@/server/pdf-attachment";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return fail("validation_failed", "Expected a JSON body.");

  const parsed = await parseJson(request, deviceSwapEnquirySchema);
  if (!parsed.ok) return parsed.response;

  try {
    return pdfAttachment(await buildDeviceSwapCustomerCopy(parsed.data), DEVICE_SWAP_PDF_FILENAME);
  } catch (error) {
    return toApiError(error);
  }
}
