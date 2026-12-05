import { z } from "zod";
import { DEVICE_SWAP_PDF_FILENAME } from "@pv/backend/domain/device-swap";
import { buildSubmittedDeviceSwap } from "@pv/backend/services/device-swap-documents";
import { staffHasPermission } from "@pv/backend/services/roles";
import { toApiError } from "@/server/api";
import { pdfAttachment } from "@/server/pdf-attachment";
import { getStaffPrincipal } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  if (!z.uuid().safeParse(enquiryId).success) return new Response(null, { status: 404 });

  try {
    const principal = await getStaffPrincipal();
    if (principal === null || !(await staffHasPermission(principal.staffId, "enquiry.manage"))) {
      return new Response(null, { status: 404 });
    }

    const bytes = await buildSubmittedDeviceSwap(enquiryId);
    return bytes === null
      ? new Response(null, { status: 404 })
      : pdfAttachment(bytes, DEVICE_SWAP_PDF_FILENAME);
  } catch (error) {
    return toApiError(error);
  }
}
