import { shallowRef } from 'vue'
import type { CopyProgress, CopyProjectResult } from '@certinova/storage/supabase'
import { errorMessage } from '@/lib/errors.ts'

export type CopyState =
  | { kind: 'choose'; problem: string | null }
  | { kind: 'copying'; teamId: string; progress: CopyProgress | null }
  | { kind: 'done'; teamId: string; result: CopyProjectResult }

export interface ProjectCopyDeps {
  copy(teamId: string, onProgress: (progress: CopyProgress) => void): Promise<CopyProjectResult>
}

const phases: Record<CopyProgress['phase'], string> = {
  reading: 'Reading the project',
  assets: 'Uploading images and fonts',
  lists: 'Copying recipient lists',
  photos: 'Uploading photos',
  designs: 'Copying designs',
  done: 'Finishing',
}

export function progressText(progress: CopyProgress | null): string {
  if (!progress) return 'Starting…'
  const step = phases[progress.phase]
  return progress.total > 0 ? `${step} · ${progress.done} of ${progress.total}` : `${step}…`
}

/** "Copy to team…": pick a team, copy with progress, then offer the copy. */
export function createProjectCopy(deps: ProjectCopyDeps) {
  const state = shallowRef<CopyState>({ kind: 'choose', problem: null })

  async function start(teamId: string): Promise<void> {
    if (state.value.kind === 'copying') return
    state.value = { kind: 'copying', teamId, progress: null }
    try {
      const result = await deps.copy(teamId, (progress) => {
        if (state.value.kind === 'copying') state.value = { kind: 'copying', teamId, progress }
      })
      state.value = { kind: 'done', teamId, result }
    } catch (error) {
      state.value = { kind: 'choose', problem: errorMessage(error) }
    }
  }

  return {
    state,
    start,
    reset: () => (state.value = { kind: 'choose', problem: null }),
  }
}
