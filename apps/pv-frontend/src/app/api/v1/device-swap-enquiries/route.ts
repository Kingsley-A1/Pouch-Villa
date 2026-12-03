import { after } from "next/server";
import {
  deviceSwapEnquirySchema,
  deviceSwapSubmissionKeySchema,
} from "@pv/backend/domain/device-swap";
import { absoluteSiteUrl } from "@pv/backend/domain/site-origin";
import { submitDeviceSwapEnquiry } from "@pv/backend/services/contact";
import { sendOperationsEmail } from "@pv/backend/services/email";
import {
  created,
  fail,
  idempotencyKey,
  ok,
  parseJson,
  requestContext,
  toApiError,
} from "@/server/api";
import { dispatchEmail } from "@/server/notify";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return fail("validation_failed", "Expected a JSON body.");

  const key = deviceSwapSubmissionKeySchema.safeParse(idempotencyKey(request));
  if (!key.success) return fail("validation_failed", "Supply a valid Idempotency-Key.");

  const parsed = await parseJson(request, deviceSwapEnquirySchema);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await submitDeviceSwapEnquiry(parsed.data, key.data, await requestContext());
    if (!result.replayed) {
      after(() =>
        dispatchEmail(
          "Device swap enquiry alert",
          sendOperationsEmail({
            subject: "New device swap enquiry",
            content: {
              title: "New device swap enquiry",
              preheader: "A device swap enquiry is waiting in Pouch Villa Admin.",
              blocks: [
                {
                  type: "paragraph",
                  text: "Review this enquiry in Contact Requests → Device swaps.",
                },
                { type: "paragraph", text: absoluteSiteUrl("/admin/contact?kind=device-swap") },
              ],
            },
          }),
        ),
      );
    }
    const confirmation = { message: "Enquiry received." };
    return result.replayed ? ok(confirmation) : created(confirmation);
  } catch (error) {
    return toApiError(error);
  }
}
