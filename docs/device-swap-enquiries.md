# Device Swap Enquiries

Customers open **Device Swap** from the storefront sidebar or mobile menu, or
follow a shared link to `/device-swap`. The form accepts guest submissions. It
captures the device type, model, name, phone/WhatsApp, 15 condition answers,
battery health when known, and optional notes. The share control sends only
the public page URL.

Staff with **View and handle contact requests** open **Admin → Contact Requests
→ Device swaps** to review the checklist, call or message the customer, and
track follow-up with the existing New, In progress, and Closed statuses. Staff
verify device condition before quoting. The public form confirms receipt on
screen. A new enquiry alerts the configured operations inbox through Resend
with a link to Admin. The email contains no customer data.

## API and deployment

`POST /api/v1/device-swap-enquiries` accepts the JSON contract defined in
`packages/pv-backend/src/domain/device-swap.ts` and a UUID v4 in the
`Idempotency-Key` header. Use the same key to retry the same submission. The
first receipt returns `201`, a replay returns `200`, and reuse of a key with a
different payload returns `409`. Invalid input returns `422` and a rate limit
returns `429`. The response contains the confirmation only.

Apply migration `0018_device_swap_enquiry.sql` through `pnpm run db:migrate`
before serving the new application version. The migration preserves existing
contact requests. Verify the existing `RESEND_EMAIL_SEND_TO` and sender
configuration in the deployment to receive staff alerts.
