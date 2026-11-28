import Link from "next/link";
import { notFound } from "next/navigation";

import { scopeFor, NotFoundError } from "@campus-msot/core/authz";
import { getOssDetail } from "@campus-msot/core/oss";

import type { Metadata } from "next";

import { OssDetailView } from "@/components/oss/views";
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

  const initialTab: StudentDetailTab =
    query.tab === "open-source" ? "open-source" : query.tab === "activity" ? "activity" : "profile";

  let oss: Awaited<ReturnType<typeof getOssDetail>> | null = null;
  try {
    oss = await getOssDetail(await scopeFor(viewer, "open_source", "read"), id);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
  }
  return (
    <StudentDetailViewShell
      mode="hq"
      audience={result.audience}
      detail={result.detail}
      activity={result.activity}
      batches={result.batches}
      transferTargets={result.transferTargets}
      handles={result.handles}
      handleConflicts={result.handleConflicts}
      isSelf={result.isSelf}
      openSourcePanel={
        oss ? <OssDetailView data={oss} zone="hq" /> : <p>No active GitHub enrolment.</p>
      }
      initialTab={initialTab}
      savedKey={query.saved}
    />
  );
}
