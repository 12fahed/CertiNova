export type SyncStatus = 'disabled' | 'idle' | 'syncing' | 'error'

export interface SyncConfig {
  supabaseUrl?: string
  supabaseAnonKey?: string
}

export function initialSyncStatus(config: SyncConfig): SyncStatus {
  return config.supabaseUrl && config.supabaseAnonKey ? 'idle' : 'disabled'
}
