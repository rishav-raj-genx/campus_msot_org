// @campus-msot/db: Drizzle schema, connection pools, migrations and seed entry points.
// Internal package: the authorization layer (Phase 5) wraps data access with Scope.
// Migration and reset tooling is NOT exported here (it reads the migrations folder from disk, which
// the Next.js bundle cannot include); scripts and tests import it from "@campus-msot/db/migrate".
export { closeDb, createDb, createPool, getDb, schema } from "./client";
export type { Database, Executor, PoolOptions } from "./client";
export { newId } from "./id";
export {
  assertLocalDisposableDatabase,
  describeDatabaseUrl,
  parseDatabaseUrl,
  UnsafeDatabaseError,
} from "./url";
export { type Transaction, type TransactionOptions, withTransaction } from "./tx";
export {
  assertCampusScope,
  campusCondition,
  type CampusScope,
  countCampusStudents,
  getCampusStudent,
  listCampusBatches,
  listCampusSections,
  listCampusStudents,
  MAX_PAGE_SIZE,
  MissingCampusScopeError,
  type StudentListParams,
} from "./scoped";
