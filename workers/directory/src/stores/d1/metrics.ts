import type {
  DayTotal,
  InstallCount,
  InstallSplit,
  MetricsDimension,
  MetricsStore,
  MonthRange,
  MonthTotal,
  RollupRun,
  SplitTotal,
  UsageEventRow,
} from '../types.ts'

// Column names by dimension. Only these reach the SQL text.
const COLUMN: Readonly<Record<MetricsDimension, string>> = {
  platform: 'platform',
  os: 'os',
  version: 'version',
  format: 'format',
}

const upsertInstalls = (key: string) =>
  `ON CONFLICT (${key}, dimension, value) DO UPDATE SET installs = excluded.installs`

export class D1MetricsStore implements MetricsStore {
  constructor(private readonly db: D1Database) {}

  async insert(rows: readonly UsageEventRow[]): Promise<boolean[]> {
    if (rows.length === 0) return []
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO events
         (id, kind, count, format, platform, os, version, install_id, time, day)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    )
    const results = await this.db.batch(
      rows.map((row) =>
        insert.bind(
          row.id,
          row.kind,
          row.count,
          row.format,
          row.platform,
          row.os,
          row.version,
          row.installId,
          row.time,
          row.day,
        ),
      ),
    )
    return results.map((result) => (result.meta.changes ?? 0) > 0)
  }

  async rollup(fromDay: number, toDay: number, months: readonly MonthRange[]): Promise<void> {
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO daily_totals
             (day, kind, platform, os, version, format, events, certificates, installs)
           SELECT day, kind, platform, os, version, coalesce(format, ''), count(*),
                  coalesce(sum(count), 0), count(DISTINCT install_id)
           FROM events WHERE day BETWEEN ?1 AND ?2
           GROUP BY day, kind, platform, os, version, coalesce(format, '')
           ON CONFLICT (day, kind, platform, os, version, format) DO UPDATE SET
             events = excluded.events,
             certificates = excluded.certificates,
             installs = excluded.installs`,
        )
        .bind(fromDay, toDay),
      ...this.#installs('daily_installs', 'day', 'day', fromDay, toDay),
    ]
    for (const month of months) {
      statements.push(
        ...this.#installs(
          'monthly_installs',
          'month',
          '?3',
          month.fromDay,
          month.toDay,
          month.month,
        ),
      )
    }
    await this.db.batch(statements)
  }

  /** Distinct installs overall and per dimension, for one period column or one fixed month. */
  #installs(
    table: 'daily_installs' | 'monthly_installs',
    key: 'day' | 'month',
    period: string,
    fromDay: number,
    toDay: number,
    month?: string,
  ): D1PreparedStatement[] {
    const groupBy = period === 'day' ? 'GROUP BY day' : ''
    const params = month === undefined ? [fromDay, toDay] : [fromDay, toDay, month]
    const all = this.db
      .prepare(
        `INSERT INTO ${table} (${key}, dimension, value, installs)
         SELECT ${period}, 'all', '', count(DISTINCT install_id)
         FROM events WHERE day BETWEEN ?1 AND ?2 ${groupBy || 'HAVING count(*) > 0'}
         ${upsertInstalls(key)}`,
      )
      .bind(...params)
    const split = (Object.keys(COLUMN) as MetricsDimension[]).map((dimension) => {
      const column = COLUMN[dimension]
      const onlyGenerate = dimension === 'format' ? "AND kind = 'generate'" : ''
      return this.db
        .prepare(
          `INSERT INTO ${table} (${key}, dimension, value, installs)
           SELECT ${period}, '${dimension}', ${column}, count(DISTINCT install_id)
           FROM events WHERE day BETWEEN ?1 AND ?2 ${onlyGenerate}
           GROUP BY ${groupBy ? 'day, ' : ''}${column}
           ${upsertInstalls(key)}`,
        )
        .bind(...params)
    })
    return [all, ...split]
  }

  async deleteBefore(day: number): Promise<number> {
    const result = await this.db.prepare('DELETE FROM events WHERE day < ?1').bind(day).run()
    return result.meta.changes ?? 0
  }

  async recordRun(run: RollupRun): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO rollups (id, ran_at, from_day, to_day, deleted) VALUES (1, ?1, ?2, ?3, ?4)
         ON CONFLICT (id) DO UPDATE SET ran_at = excluded.ran_at, from_day = excluded.from_day,
           to_day = excluded.to_day, deleted = excluded.deleted`,
      )
      .bind(run.ranAt, run.fromDay, run.toDay, run.deleted)
      .run()
  }

  async lastRun(): Promise<RollupRun | null> {
    const row = await this.db
      .prepare(
        'SELECT ran_at AS ranAt, from_day AS fromDay, to_day AS toDay, deleted FROM rollups WHERE id = 1',
      )
      .first<RollupRun>()
    return row ?? null
  }

  async generatedByDay(fromDay: number, toDay: number): Promise<DayTotal[]> {
    const { results } = await this.db
      .prepare(
        `SELECT day, sum(events) AS events, sum(certificates) AS certificates FROM daily_totals
         WHERE kind = 'generate' AND day BETWEEN ?1 AND ?2 GROUP BY day ORDER BY day`,
      )
      .bind(fromDay, toDay)
      .all<DayTotal>()
    return results
  }

  async generatedByMonth(fromDay: number): Promise<MonthTotal[]> {
    const { results } = await this.db
      .prepare(
        `SELECT strftime('%Y-%m', day * 86400, 'unixepoch') AS month, sum(events) AS events,
                sum(certificates) AS certificates
         FROM daily_totals WHERE kind = 'generate' AND day >= ?1 GROUP BY month ORDER BY month`,
      )
      .bind(fromDay)
      .all<MonthTotal>()
    return results
  }

  async generatedBy(
    dimension: MetricsDimension,
    fromDay: number,
    toDay: number,
  ): Promise<SplitTotal[]> {
    const column = COLUMN[dimension]
    const { results } = await this.db
      .prepare(
        `SELECT ${column} AS value, sum(certificates) AS certificates, sum(events) AS events
         FROM daily_totals WHERE kind = 'generate' AND day BETWEEN ?1 AND ?2
         GROUP BY ${column} ORDER BY certificates DESC, value`,
      )
      .bind(fromDay, toDay)
      .all<SplitTotal>()
    return results
  }

  async installsByDay(fromDay: number, toDay: number): Promise<InstallCount[]> {
    const { results } = await this.db
      .prepare(
        `SELECT day AS period, installs FROM daily_installs
         WHERE dimension = 'all' AND day BETWEEN ?1 AND ?2 ORDER BY day`,
      )
      .bind(fromDay, toDay)
      .all<InstallCount>()
    return results
  }

  async installsByMonth(fromMonth: string): Promise<InstallCount[]> {
    const { results } = await this.db
      .prepare(
        `SELECT month AS period, installs FROM monthly_installs
         WHERE dimension = 'all' AND month >= ?1 ORDER BY month`,
      )
      .bind(fromMonth)
      .all<InstallCount>()
    return results
  }

  async installsInMonthBy(dimension: MetricsDimension, month: string): Promise<InstallSplit[]> {
    const { results } = await this.db
      .prepare(
        `SELECT value, installs FROM monthly_installs
         WHERE month = ?1 AND dimension = ?2 ORDER BY installs DESC, value`,
      )
      .bind(month, dimension)
      .all<InstallSplit>()
    return results
  }
}
