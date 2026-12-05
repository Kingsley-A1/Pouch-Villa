export const CONTACT_STATUSES = ["new", "in_progress", "closed"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const NEXT_CONTACT_STATUS: Readonly<Record<ContactStatus, ContactStatus>> = {
  new: "in_progress",
  in_progress: "closed",
  closed: "new",
};
