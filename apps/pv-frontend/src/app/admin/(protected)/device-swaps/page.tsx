import type { Metadata } from "next";
import { requirePermission } from "@/server/session";
import { EnquiryInbox } from "../contact/enquiry-inbox";

export const metadata: Metadata = { title: "Device Swaps" };
export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<{ status?: string; before?: string }> };

export default async function DeviceSwapsAdminPage({ searchParams }: Params) {
  await requirePermission("enquiry.manage");

  return <EnquiryInbox filters={await searchParams} swapsOnly />;
}
