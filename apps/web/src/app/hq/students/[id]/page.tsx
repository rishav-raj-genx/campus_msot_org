import Link from "next/link";
import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { type StudentDetailTab } from "@/components/students/student-detail-tabs";
import { StudentDetailViewShell } from "@/components/students/student-detail-view";
import { buttonClasses } from "@/components/ui/button";
import { PermissionDenied } from "@/components/ui/feedback";
import { loadHqStudentDetailPage } from "@/lib/students-list";
import { getServerViewer } from "@/lib/zone-guards";

export const metadata: Metadata = {
  title: "Student Detail · Mirai HQ",
  robots: { index: false, follow: false },
};

export default async function HqStudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; saved?: string }>;
}) {
  const viewer = await getServerViewer();
  const { id } = await params;
  const query = await searchParams;

  const result = await loadHqStudentDetailPage(viewer, id);
  if (result.status === "not_found") notFound();
  if (result.status === "denied") {
    return (
      <PermissionDenied
        whoCanSee={result.whoCanSee}
        action={
          <Link href={result.backHref} className={buttonClasses("secondary", "sm")}>
            Go back
          </Link>
        }
      />
    );
  }

  const initialTab: StudentDetailTab = query.tab === "activity" ? "activity" : "profile";

  return (
    <StudentDetailViewShell
      mode="hq"
      audience={result.audience}
      detail={result.detail}
      activity={result.activity}
      batches={result.batches}
      transferTargets={result.transferTargets}
      isSelf={result.isSelf}
      initialTab={initialTab}
      savedKey={query.saved}
    />
  );
}
