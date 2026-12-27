import { shallowRef, type ShallowRef } from 'vue'
import type { InvitePreview, InvitesService } from '@certinova/storage/supabase'
import { errorMessage } from '@/lib/errors.ts'

export type InviteState =
  | { kind: 'missing' }
  | { kind: 'signed-out' }
  | { kind: 'loading' }
  | { kind: 'open'; preview: InvitePreview }
  /** Expired, revoked or used. */
  | { kind: 'closed'; preview: InvitePreview; message: string }
  | { kind: 'member'; preview: InvitePreview | null; teamId: string }
  | { kind: 'joining'; preview: InvitePreview }
  | { kind: 'failed'; message: string }

export interface InviteFlowDeps {
  token: string | null
  invites: () => Promise<InvitesService | null>
  signedIn: () => boolean
  /** True when the user is already in this team. */
  isMember: (teamId: string) => boolean
  /** After accepting: open the team. */
  join: (teamId: string) => Promise<void>
}

const closedMessages = {
  expired: 'This invite has expired. Invites last 7 days, so ask for a new link.',
  revoked: 'This invite was withdrawn. Ask the person who sent it for a new link.',
  used: 'This invite was already used. Each link works once, so ask for a new one.',
} as const

/** The `/invite#<token>` page: preview the team, then accept and switch to it. */
export function createInviteFlow(deps: InviteFlowDeps) {
  const state: ShallowRef<InviteState> = shallowRef({ kind: 'loading' })

  async function load(): Promise<void> {
    if (!deps.token) {
      state.value = { kind: 'missing' }
      return
    }
    if (!deps.signedIn()) {
      state.value = { kind: 'signed-out' }
      return
    }
    state.value = { kind: 'loading' }
    try {
      const invites = await deps.invites()
      if (!invites) {
        state.value = { kind: 'signed-out' }
        return
      }
      const preview = await invites.preview(deps.token)
      if (deps.isMember(preview.teamId)) {
        state.value = { kind: 'member', preview, teamId: preview.teamId }
      } else if (preview.status === 'pending') state.value = { kind: 'open', preview }
      else state.value = { kind: 'closed', preview, message: closedMessages[preview.status] }
    } catch (error) {
      state.value = { kind: 'failed', message: errorMessage(error) }
    }
  }

  async function accept(): Promise<void> {
    const current = state.value
    if (current.kind !== 'open' || !deps.token) return
    state.value = { kind: 'joining', preview: current.preview }
    try {
      const invites = await deps.invites()
      if (!invites) throw new Error('Signed out')
      const { teamId } = await invites.accept(deps.token)
      await deps.join(teamId)
    } catch (error) {
      const reason = (error as { reason?: unknown }).reason
      if (reason === 'already_member') {
        state.value = { kind: 'member', preview: current.preview, teamId: current.preview.teamId }
      } else if (
        reason === 'invite_expired' ||
        reason === 'invite_revoked' ||
        reason === 'invite_used'
      ) {
        const status = reason.slice(7) as keyof typeof closedMessages
        state.value = { kind: 'closed', preview: current.preview, message: closedMessages[status] }
      } else {
        state.value = { kind: 'failed', message: errorMessage(error) }
      }
    }
  }

  return { state, load, accept }
}
