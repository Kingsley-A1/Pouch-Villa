import {
  DEVICE_SWAP_ANSWERS,
  DEVICE_SWAP_CHECKS,
  DEVICE_SWAP_TYPES,
  type DeviceSwapDetails,
} from "@pv/backend/domain/device-swap";

export function DeviceSwapSummary({ device }: { device: DeviceSwapDetails }) {
  return (
    <div className="mt-3 border-t border-(--pv-line) pt-3">
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="text-(--pv-muted)">Current device</dt>
          <dd className="font-semibold break-words">
            {DEVICE_SWAP_TYPES.find(({ id }) => id === device.deviceType)?.label} · {device.model}
          </dd>
        </div>
        <div>
          <dt className="text-(--pv-muted)">Device requested</dt>
          <dd className="font-semibold break-words">{device.desiredDevice ?? "Not specified"}</dd>
        </div>
      </dl>
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">Device condition</summary>
        <dl className="divide-y divide-(--pv-line) border-y border-(--pv-line) text-sm">
          {DEVICE_SWAP_CHECKS.map(({ id, label }) => (
            <div key={id} className="flex justify-between gap-3 py-2">
              <dt>{label}</dt>
              <dd className="shrink-0 text-(--pv-muted)">
                {DEVICE_SWAP_ANSWERS.find((answer) => answer.id === device.checks[id])?.label}
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-2">
            <dt>Battery health</dt>
            <dd className="text-(--pv-muted)">
              {device.batteryHealth === null ? "Unknown" : `${device.batteryHealth}%`}
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
