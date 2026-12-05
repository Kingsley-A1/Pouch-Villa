import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePermission } from "@/server/session";
import { EnquiryInbox } from "./enquiry-inbox";

export const metadata: Metadata = { title: "Contact requests" };
export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<{ status?: string; kind?: string; before?: string }> };

export default async function ContactAdminPage({ searchParams }: Params) {
  await requirePermission("enquiry.manage");

  const filters = await searchParams;
  if (filters.kind === "device-swap") {
    const query = new URLSearchParams();
    if (filters.status) query.set("status", filters.status);
    if (filters.before) query.set("before", filters.before);
    redirect(query.size ? `/admin/device-swaps?${query}` : "/admin/device-swaps");
  }

  return <EnquiryInbox filters={filters} />;
}
