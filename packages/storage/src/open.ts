import type { DataSource } from './data-source.ts'
import {
  createLocalServices,
  type LocalServices,
  type LocalServicesOptions,
} from './local/index.ts'
import type { PurgeResult } from './local/retention.ts'
import { migrate, type MigrateResult } from './schema/migrate.ts'
import type { SqlDriver } from './sql/driver.ts'
import { createSqliteDataSource } from './sqlite/data-source.ts'

export interface DeviceDatabase {
  data: DataSource
  local: LocalServices
  migration: MigrateResult
  purged: PurgeResult
}

/** Migrates, builds the repositories and runs the retention purge. Same steps on every platform. */
export async function openDeviceDatabase(
  driver: SqlDriver,
  options: LocalServicesOptions = {},
): Promise<DeviceDatabase> {
  const migration = await migrate(driver)
  const data = createSqliteDataSource(driver, options)
  const local = createLocalServices(driver, options)
  const purged = await local.retention.purge()
  return { data, local, migration, purged }
}
