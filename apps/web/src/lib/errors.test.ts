import { describe, expect, it } from 'vitest'
import { StorageError } from '@certinova/storage'
import { errorMessage } from './errors.ts'

describe('errorMessage', () => {
  it('explains a team ID that a deleted team used', () => {
    const error = new StorageError('conflict', 'This team ID belonged to a deleted team', {
      reason: 'team_id_used',
    })
    expect(errorMessage(error)).toBe(
      'This team can’t be created with that ID, because a deleted team used it. Try creating the team again.',
    )
  })
})
