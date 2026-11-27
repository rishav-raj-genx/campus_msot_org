"use client";

import { LockIcon, MinusCircleIcon } from "./icons";
import { StatusChip, type StatusTone } from "./status-chip";
import { Tooltip } from "./tooltip";

import { formatAbsolute, formatRelative, formatShortDate } from "@/lib/format-time";

/** Data states for platform-derived values (plan.md §12.6). */
export const DATA_STATES = [
  "not_linked",
  "pending_first_sync",
  "ok",
  "stale",
  "fetch_failed",
  "not_found",
  "private",
  "not_available",
  "manual_pending",
  "manual_verified",
] as const;
export type DataState = (typeof DATA_STATES)[number];

const TONE: Record<DataState, StatusTone> = {
  not_linked: "state-not-linked",
  pending_first_sync: "state-pending",
  ok: "state-ok",
  stale: "state-stale",
  fetch_failed: "state-failed",
  not_found: "state-failed",
  private: "state-not-linked",
  not_available: "state-not-linked",
  manual_pending: "state-pending",
  manual_verified: "state-ok",
};

const ICON_OVERRIDE: Partial<Record<DataState, typeof LockIcon>> = {
  private: LockIcon,
  not_available: MinusCircleIcon,
};

export interface DataStateBadgeProps {
  state: DataState;
  /**
   * The relevant time: last successful update (ok, stale, fetch_failed) or verification time
   * (manual_verified). Shown relatively, with the absolute IST time in a tooltip.
   */
  at?: Date | string | null;
  /** fetch_failed: why the latest attempt failed (shown in the tooltip). */
  reason?: string;
  /** For tests and server-computed views; defaults to the current time. */
  now?: Date;
  size?: "sm" | "md";
  className?: string;
}

function label(
  state: DataState,
  at: Date | string | null | undefined,
  now: Date | undefined,
): string {
  switch (state) {
    case "not_linked":
      return "Not linked";
    case "pending_first_sync":
      return "Syncing…";
    case "ok":
      return at ? `Updated ${formatRelative(at, now)}` : "Up to date";
    case "stale":
      return at ? `Stale: updated ${formatRelative(at, now)}` : "Stale";
    case "fetch_failed":
      return "Couldn't refresh";
    case "not_found":
      return "Profile not found: check your handle";
    case "private":
      return "Private on platform";
    case "not_available":
      return "Not available";
    case "manual_pending":
      return "Self-reported · pending";
    case "manual_verified":
      return at ? `Verified by campus team on ${formatShortDate(at)}` : "Verified by campus team";
  }
}

function tooltipText(state: DataState, at: Date | string | null | undefined, reason?: string) {
  const parts: string[] = [];
  if (state === "fetch_failed" && reason) parts.push(`Reason: ${reason}`);
  if (at) {
    parts.push(
      state === "manual_verified"
        ? `Verified ${formatAbsolute(at)}`
        : `Last updated ${formatAbsolute(at)}`,
    );
  }
  return parts.join(" · ");
}

export function DataStateBadge({
  state,
  at,
  reason,
  now,
  size = "md",
  className,
}: DataStateBadgeProps) {
  const text = label(state, at, now);
  const details = tooltipText(state, at, reason);
  const chip = (
    <StatusChip tone={TONE[state]} icon={ICON_OVERRIDE[state]} size={size} className={className}>
      {/* Relative time depends on the clock, so server and client text may differ by a minute. */}
      <span suppressHydrationWarning>{text}</span>
      {details ? <span className="sr-only"> ({details})</span> : null}
    </StatusChip>
  );
  if (!details) return <span data-state={state}>{chip}</span>;
  return (
    <Tooltip content={details}>
      {/* Focusable so keyboard users can open the tooltip; the details are also in sr-only text. */}
      <span data-state={state} tabIndex={0} className="inline-flex rounded-full">
        {chip}
      </span>
    </Tooltip>
  );
}
