import { checkAdminZoneAccess } from "@/lib/zone-guards";

export const metadata = {
  title: "Campus Admin",
};

export default async function AdminHomePage() {
  const access = await checkAdminZoneAccess();
  if (!access.allowed) return null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-text-muted">Campus Admin Console</p>
        <h1 className="text-2xl font-semibold">{access.data.campusName}</h1>
      </div>

      <section className="rounded-card border border-border-subtle bg-card-bg p-5">
        <h2 className="mb-2 text-base font-semibold">Available Modules</h2>
        <p className="text-sm text-text-muted">
          Your campus-scoped admin session is active. Student roster management, verification queue,
          opportunities, and campus reports arrive in upcoming phases.
        </p>
      </section>
    </div>
  );
}
