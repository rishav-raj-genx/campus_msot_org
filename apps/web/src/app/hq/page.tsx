import { checkHqZoneAccess } from "@/lib/zone-guards";

export const metadata = {
  title: "Mirai HQ",
};

export default async function HqHomePage() {
  const access = await checkHqZoneAccess();
  if (!access.allowed) return null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-text-muted">Mirai HQ Console</p>
        <h1 className="text-2xl font-semibold">Global Administration</h1>
      </div>

      <section className="rounded-card border border-border-subtle bg-card-bg p-5">
        <h2 className="mb-2 text-base font-semibold">Available Modules</h2>
        <p className="text-sm text-text-muted">
          Your Super Admin session with TOTP MFA is active. Campus structure, admin management,
          academics, readiness configuration, and cross-campus reports arrive in upcoming phases.
        </p>
      </section>
    </div>
  );
}
