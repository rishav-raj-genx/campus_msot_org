import { AssessmentPage, type AssessmentPageProps } from "@/components/assessments/assessment-page";

export default function Page(props: AssessmentPageProps) {
  return <AssessmentPage {...props} hq={false} />;
}
