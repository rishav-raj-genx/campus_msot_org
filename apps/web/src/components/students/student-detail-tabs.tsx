"use client";

import type { ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const STUDENT_DETAIL_TABS = ["profile", "activity", "open-source"] as const;
export type StudentDetailTab = (typeof STUDENT_DETAIL_TABS)[number];

/** Student record sections delivered through Phase 12. */
export function StudentDetailTabs({
  initial,
  profilePanel,
  activityPanel,
  openSourcePanel,
}: {
  readonly initial: StudentDetailTab;
  readonly profilePanel: ReactNode;
  readonly activityPanel: ReactNode;
  readonly openSourcePanel?: ReactNode;
}) {
  return (
    <Tabs defaultValue={initial}>
      <TabsList aria-label="Student record sections">
        <TabsTrigger value="profile">Profile &amp; Roster</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
        <TabsTrigger value="open-source">Open Source</TabsTrigger>
      </TabsList>
      <TabsContent value="profile">{profilePanel}</TabsContent>
      <TabsContent value="activity">{activityPanel}</TabsContent>
      <TabsContent value="open-source">
        {openSourcePanel ?? "No GitHub data available."}
      </TabsContent>
    </Tabs>
  );
}
