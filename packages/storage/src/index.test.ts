import { describe, expect, it } from 'vitest'
import { databasePath } from './index.ts'

describe('databasePath', () => {
  it('joins the directory and filename', () => {
    expect(databasePath()).toBe('/certinova.sqlite3')
    expect(databasePath('/data/')).toBe('/data/certinova.sqlite3')
  })
})
