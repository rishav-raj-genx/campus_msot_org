"use client";

import type { ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const STUDENT_DETAIL_TABS = ["profile", "activity"] as const;
export type StudentDetailTab = (typeof STUDENT_DETAIL_TABS)[number];

/**
 * Student detail tabs (Prompt 8.3, P8-AC-3): strictly Profile/Roster and Activity only until later
 * phases build Coding, OSS, Work, Readiness, and Academics.
 */
export function StudentDetailTabs({
  initial,
  profilePanel,
  activityPanel,
}: {
  readonly initial: StudentDetailTab;
  readonly profilePanel: ReactNode;
  readonly activityPanel: ReactNode;
}) {
  return (
    <Tabs defaultValue={initial}>
      <TabsList aria-label="Student record sections">
        <TabsTrigger value="profile">Profile &amp; Roster</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
      </TabsList>
      <TabsContent value="profile">{profilePanel}</TabsContent>
      <TabsContent value="activity">{activityPanel}</TabsContent>
    </Tabs>
  );
}
