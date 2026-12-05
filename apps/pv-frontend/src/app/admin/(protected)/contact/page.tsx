import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { CONTACT_STATUSES } from "@pv/backend/domain/contact-status";
import { listContactRequests } from "@pv/backend/services/contact";
import { absoluteUrl } from "@/lib/seo";
import { DEVICE_SWAP_PATH } from "@/lib/store-nav";
import { formatPhoneLocal } from "@pv/backend/domain/phone";
import { requirePermission } from "@/server/session";
import { ShareDeviceSwap } from "@/components/share-device-swap";
import { SavedViews } from "@/components/admin/saved-views";
import { DeviceSwapSummary } from "./device-swap-summary";
import { EnquiryActions } from "./enquiry-actions";

export const metadata: Metadata = { title: "Contact requests" };
export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<{ status?: string; kind?: string; before?: string }> };

const PAGE_SIZE = 50;

const LABELS: Record<string, string> = {
  new: "New",
  in_progress: "In progress",
  closed: "Closed",
};

export default async function ContactAdminPage({ searchParams }: Params) {
  await requirePermission("enquiry.manage");

  const { status, kind, before } = await searchParams;
  const filter = CONTACT_STATUSES.find((candidate) => candidate === status) ?? "new";
  const swapsOnly = kind === "device-swap";
  const cursor = z.uuid().safeParse(before);
  const rows = await listContactRequests({
    status: filter,
    swapsOnly,
    limit: PAGE_SIZE + 1,
    ...(cursor.success ? { before: cursor.data } : {}),
  });
  const enquiries = rows.slice(0, PAGE_SIZE);
  const older = rows.length > PAGE_SIZE ? enquiries.at(-1)?.id : undefined;
  const currentQuery = queryString(filter, swapsOnly);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-bold">Contact requests</h1>
        <ShareDeviceSwap url={absoluteUrl(DEVICE_SWAP_PATH)} />
      </div>

      <nav
        aria-label="Enquiry type"
        className="mt-4 flex flex-wrap gap-2 border-b border-(--pv-line)"
      >
        {(
          [
            ["All enquiries", false],
            ["Device swaps", true],
          ] as const
        ).map(([label, swaps]) => (
          <Link
            key={label}
            href={`/admin/contact?${queryString(filter, swaps)}`}
            aria-current={swapsOnly === swaps ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 px-2 text-sm font-semibold ${
              swapsOnly === swaps
                ? "border-(--pv-red) text-(--pv-red)"
                : "border-transparent text-(--pv-muted)"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-4 flex flex-wrap gap-2">
        {CONTACT_STATUSES.map((candidate) => (
          <Link
            key={candidate}
            href={`/admin/contact?${queryString(candidate, swapsOnly)}`}
            aria-current={filter === candidate ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
              filter === candidate
                ? "border-(--pv-red) bg-(--pv-red) text-(--pv-on-brand)"
                : "border-(--pv-line) bg-(--pv-surface)"
            }`}
          >
            {LABELS[candidate]}
          </Link>
        ))}
      </div>

      <SavedViews screen="contact" currentQuery={currentQuery} />

      {enquiries.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-(--pv-line) bg-(--pv-surface) p-6 text-sm text-(--pv-muted)">
          {filter === "new" ? "No new enquiries." : `Nothing ${LABELS[filter]?.toLowerCase()}.`}
        </p>
      ) : (
        <ul className="mt-6 grid gap-4 lg:grid-cols-2">
          {enquiries.map((enquiry) => (
            <li
              key={enquiry.id}
              className="rounded-2xl border border-(--pv-line) bg-(--pv-surface) p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{enquiry.name}</p>
                  {/* Both are shown because either may be the only way to reply. */}
                  <p className="text-sm break-words text-(--pv-muted)">
                    {[
                      enquiry.email,
                      enquiry.phone === null ? null : formatPhoneLocal(enquiry.phone),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <time
                  className="text-xs text-(--pv-muted)"
                  dateTime={enquiry.submittedAt.toISOString()}
                >
                  {formatLagos(enquiry.submittedAt)}
                </time>
              </div>

              {enquiry.orderReference ? (
                <p className="mt-2 font-mono text-sm font-bold">{enquiry.orderReference}</p>
              ) : null}
              {enquiry.subject ? <p className="mt-2 font-semibold">{enquiry.subject}</p> : null}
              {enquiry.deviceSwap ? <DeviceSwapSummary device={enquiry.deviceSwap} /> : null}
              {enquiry.message ? (
                <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line">
                  {enquiry.message}
                </p>
              ) : null}
              {enquiry.deviceSwap && enquiry.phone ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`tel:${enquiry.phone}`} className="button-ghost text-sm">
                    Call
                  </a>
                  <a
                    href={`https://wa.me/${enquiry.phone.replace(/\D/g, "")}`}
                    className="button-ghost text-sm"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    WhatsApp
                  </a>
                  <a
                    href={`/api/v1/admin/device-swap-enquiries/${enquiry.id}/pdf`}
                    className="button-ghost text-sm"
                    download
                  >
                    Download PDF
                  </a>
                </div>
              ) : null}

              <EnquiryActions
                id={enquiry.id}
                status={enquiry.status}
                staffNote={enquiry.staffNote}
              />
            </li>
          ))}
        </ul>
      )}
      {cursor.success || older ? (
        <nav aria-label="Enquiry pages" className="mt-5 flex flex-wrap gap-2">
          {cursor.success ? (
            <Link href={`/admin/contact?${currentQuery}`} className="button-ghost text-sm">
              Newest enquiries
            </Link>
          ) : null}
          {older ? (
            <Link
              href={`/admin/contact?${currentQuery}&before=${older}`}
              className="button-ghost text-sm"
            >
              Older enquiries
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function queryString(status: string, swapsOnly: boolean): string {
  const query = new URLSearchParams({ status });
  if (swapsOnly) query.set("kind", "device-swap");
  return query.toString();
}

function formatLagos(value: Date): string {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(value);
}
