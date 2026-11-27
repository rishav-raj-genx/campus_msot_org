// @campus-msot/db: Drizzle schema, connection pools, migrations and seed entry points.
// Internal package: the authorization layer (Phase 5) wraps data access with Scope.
export { closeDb, createDb, createPool, getDb, schema } from "./client";
export type { Database, Executor, PoolOptions } from "./client";
export { newId } from "./id";
export { MIGRATIONS_DIR, runMigrations } from "./migrate";
export { resetLocalDatabase } from "./reset";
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
