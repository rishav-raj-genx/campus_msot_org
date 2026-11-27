import Link from "next/link";

import { visibleNav, HQ_NAV } from "@/components/shells/nav-config";
import { checkHqZoneAccess } from "@/lib/zone-guards";

export const metadata = {
  title: "Mirai HQ",
};

export default async function HqHomePage() {
  const access = await checkHqZoneAccess();
  if (!access.allowed) return null;
  // Only modules that are live are listed (nav-config convention: no dead links).
  const modules = visibleNav(HQ_NAV).filter((item) => item.href !== "/hq");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-text-muted">Mirai HQ Console</p>
        <h1 className="text-2xl font-semibold">Global Administration</h1>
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
          Your Super Admin session with TOTP MFA is active. The cross-campus overview, students,
          academics, readiness configuration and reports arrive in later phases.
        </p>
      </section>
    </div>
  );
}
