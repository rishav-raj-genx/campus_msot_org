import { scopeFor, type AuthenticatedViewer } from "@campus-msot/core/authz";
import {
  getOwnMemberPreview,
  getOwnProfileSnapshot,
  type DalExecutor,
  type MemberPreview,
  type OwnProfileSnapshot,
} from "@campus-msot/core/dal";
import { getCodeforcesCard, type CodeforcesCardData } from "@campus-msot/core/sync";

export interface ProfilePageData {
  readonly codeforces: CodeforcesCardData;
  readonly snapshot: OwnProfileSnapshot;
  readonly preview: MemberPreview;
}

export async function loadProfilePage(
  viewer: AuthenticatedViewer,
  db?: DalExecutor,
): Promise<ProfilePageData> {
  const scope = await scopeFor(viewer, "profile", "read", db ? { db } : {});
  const snapshot = await getOwnProfileSnapshot(scope, db);
  const preview = await getOwnMemberPreview(scope, db);
  const codeforces = await getCodeforcesCard(scope, snapshot.studentId, db);
  return { snapshot, preview, codeforces };
}
