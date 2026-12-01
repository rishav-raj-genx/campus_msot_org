import Link from "next/link";

import { scoresUpdating } from "@campus-msot/core/scoring";

import { StatusChip } from "@/components/ui/status-chip";
import { loadMemberHome } from "@/lib/member-home";
import { checkMemberZoneAccess } from "@/lib/zone-guards";

export const metadata = {
  title: "Member Portal",
};

/** Modules that exist today. Later phases add entries here as they ship (no dead links). */
const AVAILABLE_MODULES = [
  {
    href: "/app/me/profile",
    title: "Edit Profile",
    description: "Update your links, skills and sharing choices, and preview your profile.",
  },
  {
    href: "/app/me/settings",
    title: "Settings",
    description: "See where you are signed in, sign out other devices, and change your password.",
  },
] as const;

export default async function MemberHomePage() {
  const access = await checkMemberZoneAccess("/app");
  if (!access.allowed) return null;

  const { viewer } = access.data;
  // The page guard already sent an incomplete profile to /app/onboarding; the gated scope inside
  // loadMemberHome enforces the same rule on the server again.
  const context = await loadMemberHome(viewer);
  const updating = await scoresUpdating();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-text-muted">Member Portal</p>
          <h1 className="text-2xl font-semibold">Welcome, {viewer.name}</h1>
          <p className="text-sm text-text-muted" data-testid="member-context">
            {context.campusLabel}
            {context.batchLabel ? ` · ${context.batchLabel}` : " · No active batch"}
          </p>
        </div>
        <StatusChip tone="success">Profile complete</StatusChip>
      </div>

      <section aria-labelledby="modules-heading" className="flex flex-col gap-3">
        {updating ? (
          <p role="status" className="rounded border border-border-strong p-3">
            Scores updating…
          </p>
        ) : null}
        <h2 id="modules-heading" className="text-xl font-semibold">
          Available now
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {AVAILABLE_MODULES.map((module) => (
            <li key={module.href}>
              <Link
                href={module.href}
                className="flex h-full flex-col gap-1 rounded-card border border-border-subtle bg-card-bg p-4 hover:border-border-strong"
              >
                <span className="font-semibold">{module.title}</span>
                <span className="text-sm text-text-muted">{module.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-sm text-text-muted">
          Programming leaderboards, open-source tracking, opportunities and readiness are being
          built and will appear here when they are ready.
        </p>
      </section>
    </div>
  );
}
