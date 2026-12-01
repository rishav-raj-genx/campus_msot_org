export const STUDENT_DETAIL_TABS = [
  "profile",
  "coding",
  "activity",
  "open-source",
  "work",
  "achievements",
  "certificates",
] as const;
export type StudentDetailTab = (typeof STUDENT_DETAIL_TABS)[number];
