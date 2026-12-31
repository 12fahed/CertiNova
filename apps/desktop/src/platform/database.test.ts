import { describe, expect, it } from 'vitest'
import { openDesktopDatabase } from './database.ts'
import type { Invoke } from './ipc.ts'

describe('desktop database', () => {
  it('reports a database that cannot open, without throwing', async () => {
    const invoke: Invoke = async () => {
      throw { code: 'io', message: 'Permission denied' }
    }
    expect(await openDesktopDatabase(invoke, '2.0.0')).toEqual({
      kind: 'unsupported',
      reason: 'init-failed',
      message: 'Permission denied',
    })
  })
})
