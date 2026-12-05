import { z } from "zod";
import { isPhone } from "./phone";

export const DEVICE_SWAP_PDF_FILENAME = "pouch-villa-device-swap-enquiry.pdf";

export const DEVICE_SWAP_TYPES = [
  { id: "smartphone", label: "Smartphone" },
  { id: "tablet", label: "Tablet" },
  { id: "laptop", label: "Laptop" },
] as const;

export const DEVICE_SWAP_CHECKS = [
  { id: "screen_replaced", label: "Screen replaced" },
  { id: "true_tone", label: "True Tone working" },
  { id: "battery_replaced", label: "Battery replaced" },
  { id: "camera_replaced", label: "Camera replaced" },
  { id: "front_camera", label: "Front camera working" },
  { id: "silent_side_button", label: "Silent/side button working" },
  { id: "volume_buttons", label: "Volume buttons working" },
  { id: "power_button", label: "Power button working" },
  { id: "wifi", label: "Wi-Fi working" },
  { id: "bluetooth", label: "Bluetooth working" },
  { id: "sharing", label: "AirDrop / sharing working" },
  { id: "earpiece", label: "Earpiece working" },
  { id: "microphone", label: "Microphone working" },
  { id: "speakers", label: "Speakers working" },
  { id: "body_intact", label: "Screws/body intact" },
] as const;

export const DEVICE_SWAP_ANSWERS = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
  { id: "unsure", label: "Not sure" },
  { id: "not_applicable", label: "Not applicable" },
] as const;

const deviceSwapDetailsSchema = z.strictObject({
  deviceType: z.enum(DEVICE_SWAP_TYPES.map(({ id }) => id)),
  model: z.string().trim().min(1, "Enter your current device.").max(120),
  desiredDevice: z
    .string()
    .trim()
    .max(120)
    .transform((value) => value || undefined)
    .optional(),
  checks: z.record(
    z.enum(DEVICE_SWAP_CHECKS.map(({ id }) => id)),
    z.enum(
      DEVICE_SWAP_ANSWERS.map(({ id }) => id),
      "Choose an answer.",
    ),
  ),
  batteryHealth: z.int().min(0).max(100).nullable().default(null),
});

export const deviceSwapEnquirySchema = deviceSwapDetailsSchema.extend({
  name: z.string().trim().min(1, "Enter your name.").max(200),
  phone: z.string().trim().max(40).refine(isPhone, "Enter a Nigerian mobile number."),
  notes: z.string().trim().max(2000).optional(),
});

export const deviceSwapSubmissionKeySchema = z.uuidv4();

export type DeviceSwapDetails = z.output<typeof deviceSwapDetailsSchema>;
export type DeviceSwapEnquiry = z.output<typeof deviceSwapEnquirySchema>;
