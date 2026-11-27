import Link from "next/link";

import { ADMIN_NAV, visibleNav } from "@/components/shells/nav-config";
import { checkAdminZoneAccess } from "@/lib/zone-guards";

export const metadata = {
  title: "Campus Admin",
};

export default async function AdminHomePage() {
  const access = await checkAdminZoneAccess();
  if (!access.allowed) return null;
  const modules = visibleNav(ADMIN_NAV).filter((item) => item.href !== "/admin");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-text-muted">Campus Admin Console</p>
        <h1 className="text-2xl font-semibold">{access.data.campusName}</h1>
      </div>

      <section className="flex flex-col gap-3 rounded-card border border-border-subtle bg-card-bg p-5">
        <h2 className="text-base font-semibold">Available modules</h2>
        {modules.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {modules.map((item) => (
              <li key={item.id}>
                <Link href={item.href} className="text-accent-text underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-sm text-text-muted">
          Your campus-scoped admin session is active. Verification queue, readiness, opportunities,
          and campus reports arrive in upcoming phases.
        </p>
      </section>
    </div>
  );
}
