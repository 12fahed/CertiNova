export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      assets: {
        Row: {
          created_at: string
          id: string
          kind: string
          mime: string
          name: string
          sha256: string
          size: number
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          mime: string
          name: string
          sha256: string
          size: number
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          mime?: string
          name?: string
          sha256?: string
          size?: number
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'assets_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'assets_team_id_sha256_fkey'
            columns: ['team_id', 'sha256']
            isOneToOne: false
            referencedRelation: 'team_files'
            referencedColumns: ['team_id', 'sha256']
          },
        ]
      }
      batch_photos: {
        Row: {
          batch_id: string
          file_key: string
          file_name: string
          height: number
          mime: string
          sha256: string
          size: number
          team_id: string
          width: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          file_key: string
          file_name: string
          height: number
          mime: string
          sha256: string
          size: number
          team_id: string
          width: number
        }
        Update: {
          batch_id?: string
          file_key?: string
          file_name?: string
          height?: number
          mime?: string
          sha256?: string
          size?: number
          team_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: 'batch_photos_team_id_batch_id_fkey'
            columns: ['team_id', 'batch_id']
            isOneToOne: false
            referencedRelation: 'batches'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'batch_photos_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'batch_photos_team_id_sha256_fkey'
            columns: ['team_id', 'sha256']
            isOneToOne: false
            referencedRelation: 'team_files'
            referencedColumns: ['team_id', 'sha256']
          },
        ]
      }
      batch_rows: {
        Row: {
          batch_id: string
          id: string
          position: number
          record: string | null
          signature: string | null
          team_id: string
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          id?: string
          position: number
          record?: string | null
          signature?: string | null
          team_id: string
          values: NonNullable<Json>
        }
        Update: {
          batch_id?: string
          id?: string
          position?: number
          record?: string | null
          signature?: string | null
          team_id?: string
          values?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: 'batch_rows_team_id_batch_id_fkey'
            columns: ['team_id', 'batch_id']
            isOneToOne: false
            referencedRelation: 'batches'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'batch_rows_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      batches: {
        Row: {
          created_at: string
          design_id: string | null
          design_version_id: string | null
          id: string
          key_id: string | null
          kind: string
          options: Json | null
          project_id: string
          purged_at: string | null
          recipient_list_id: string | null
          row_count: number
          status: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          design_id?: string | null
          design_version_id?: string | null
          id?: string
          key_id?: string | null
          kind: string
          options?: Json | null
          project_id: string
          purged_at?: string | null
          recipient_list_id?: string | null
          row_count?: number
          status: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          design_id?: string | null
          design_version_id?: string | null
          id?: string
          key_id?: string | null
          kind?: string
          options?: Json | null
          project_id?: string
          purged_at?: string | null
          recipient_list_id?: string | null
          row_count?: number
          status?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'batches_team_id_design_id_fkey'
            columns: ['team_id', 'design_id']
            isOneToOne: false
            referencedRelation: 'designs'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'batches_team_id_design_version_id_fkey'
            columns: ['team_id', 'design_version_id']
            isOneToOne: false
            referencedRelation: 'design_versions'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'batches_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'batches_team_id_project_id_fkey'
            columns: ['team_id', 'project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'batches_team_id_recipient_list_id_fkey'
            columns: ['team_id', 'recipient_list_id']
            isOneToOne: false
            referencedRelation: 'recipient_lists'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      design_locks: {
        Row: {
          acquired_at: string
          design_id: string
          expires_at: string
          holder: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          design_id: string
          expires_at: string
          holder: string
          team_id: string
        }
        Update: {
          acquired_at?: string
          design_id?: string
          expires_at?: string
          holder?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'design_locks_team_id_design_id_fkey'
            columns: ['team_id', 'design_id']
            isOneToOne: false
            referencedRelation: 'designs'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'design_locks_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      design_versions: {
        Row: {
          created_at: string
          design_id: string
          document: NonNullable<Json>
          id: string
          label: string | null
          number: number
          reason: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          design_id: string
          document: NonNullable<Json>
          id?: string
          label?: string | null
          number: number
          reason: string
          team_id: string
        }
        Update: {
          created_at?: string
          design_id?: string
          document?: NonNullable<Json>
          id?: string
          label?: string | null
          number?: number
          reason?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'design_versions_team_id_design_id_fkey'
            columns: ['team_id', 'design_id']
            isOneToOne: false
            referencedRelation: 'designs'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'design_versions_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      designs: {
        Row: {
          created_at: string
          document: NonNullable<Json>
          id: string
          name: string
          project_id: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document: NonNullable<Json>
          id?: string
          name: string
          project_id: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          document?: NonNullable<Json>
          id?: string
          name?: string
          project_id?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'designs_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'designs_team_id_project_id_fkey'
            columns: ['team_id', 'project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      folders: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'folders_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'folders_team_id_parent_id_fkey'
            columns: ['team_id', 'parent_id']
            isOneToOne: false
            referencedRelation: 'folders'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          created_at: string
          folder_id: string | null
          id: string
          name: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          folder_id?: string | null
          id?: string
          name: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          folder_id?: string | null
          id?: string
          name?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'projects_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'projects_team_id_folder_id_fkey'
            columns: ['team_id', 'folder_id']
            isOneToOne: false
            referencedRelation: 'folders'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      recipient_lists: {
        Row: {
          columns: NonNullable<Json>
          created_at: string
          field_map: NonNullable<Json>
          id: string
          name: string
          photo_count: number
          project_id: string
          purged_at: string | null
          row_count: number
          source: Json | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          columns: NonNullable<Json>
          created_at?: string
          field_map?: NonNullable<Json>
          id?: string
          name: string
          photo_count?: number
          project_id: string
          purged_at?: string | null
          row_count?: number
          source?: Json | null
          team_id: string
          updated_at?: string
        }
        Update: {
          columns?: NonNullable<Json>
          created_at?: string
          field_map?: NonNullable<Json>
          id?: string
          name?: string
          photo_count?: number
          project_id?: string
          purged_at?: string | null
          row_count?: number
          source?: Json | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'recipient_lists_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'recipient_lists_team_id_project_id_fkey'
            columns: ['team_id', 'project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      recipient_photos: {
        Row: {
          created_at: string
          file_key: string
          file_name: string
          height: number
          id: string
          list_id: string
          mime: string
          sha256: string
          size: number
          team_id: string
          width: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_key: string
          file_name: string
          height: number
          id?: string
          list_id: string
          mime: string
          sha256: string
          size: number
          team_id: string
          width: number
        }
        Update: {
          created_at?: string
          file_key?: string
          file_name?: string
          height?: number
          id?: string
          list_id?: string
          mime?: string
          sha256?: string
          size?: number
          team_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: 'recipient_photos_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'recipient_photos_team_id_list_id_fkey'
            columns: ['team_id', 'list_id']
            isOneToOne: false
            referencedRelation: 'recipient_lists'
            referencedColumns: ['team_id', 'id']
          },
          {
            foreignKeyName: 'recipient_photos_team_id_sha256_fkey'
            columns: ['team_id', 'sha256']
            isOneToOne: false
            referencedRelation: 'team_files'
            referencedColumns: ['team_id', 'sha256']
          },
        ]
      }
      recipient_rows: {
        Row: {
          id: string
          list_id: string
          position: number
          team_id: string
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          list_id: string
          position: number
          team_id: string
          values: NonNullable<Json>
        }
        Update: {
          id?: string
          list_id?: string
          position?: number
          team_id?: string
          values?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: 'recipient_rows_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'recipient_rows_team_id_list_id_fkey'
            columns: ['team_id', 'list_id']
            isOneToOne: false
            referencedRelation: 'recipient_lists'
            referencedColumns: ['team_id', 'id']
          },
        ]
      }
      settings: {
        Row: {
          key: string
          team_id: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          team_id: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          team_id?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: 'settings_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      team_files: {
        Row: {
          created_at: string
          mime: string
          sha256: string
          size: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          mime: string
          sha256: string
          size: number
          team_id: string
        }
        Update: {
          created_at?: string
          mime?: string
          sha256?: string
          size?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'team_files_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      team_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          revoked_at: string | null
          role: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          revoked_at?: string | null
          role: string
          team_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          role?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'team_invites_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          role: string
          team_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: string
          team_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          team_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'team_members_team_id_fkey'
            columns: ['team_id']
            isOneToOne: false
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      team_usage: {
        Row: {
          recipient_rows: number
          storage_bytes: number
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          recipient_rows?: number
          storage_bytes?: number
          team_id: string
          updated_at?: string
        }
        Update: {
          recipient_rows?: number
          storage_bytes?: number
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'team_usage_team_id_fkey'
            columns: ['team_id']
            isOneToOne: true
            referencedRelation: 'teams'
            referencedColumns: ['id']
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: {
        Args: { token: string }
        Returns: {
          role: string
          team_id: string
        }[]
      }
      account_deletion_check: {
        Args: Record<PropertyKey, never>
        Returns: {
          outcome: string
          team_id: string
          team_name: string
        }[]
      }
      acquire_design_lock: {
        Args: { design_id: string }
        Returns: {
          acquired_at: string
          design_id: string
          expires_at: string
          holder: string
          team_id: string
        }
        SetofOptions: {
          from: '*'
          to: 'design_locks'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_batch_rows: {
        Args: { batch_id: string; photo_ids?: string[]; rows: Json }
        Returns: {
          created_at: string
          design_id: string | null
          design_version_id: string | null
          id: string
          key_id: string | null
          kind: string
          options: Json | null
          project_id: string
          purged_at: string | null
          recipient_list_id: string | null
          row_count: number
          status: string
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'batches'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      append_recipient_rows: {
        Args: { list_id: string; rows: Json }
        Returns: {
          columns: NonNullable<Json>
          created_at: string
          field_map: NonNullable<Json>
          id: string
          name: string
          photo_count: number
          project_id: string
          purged_at: string | null
          row_count: number
          source: Json | null
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'recipient_lists'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      break_design_lock: { Args: { design_id: string }; Returns: boolean }
      create_batch: {
        Args: {
          design_id?: string
          id?: string
          key_id?: string
          kind: string
          options?: Json
          photo_ids?: string[]
          project_id: string
          recipient_list_id?: string
          rows?: Json
          status?: string
        }
        Returns: {
          created_at: string
          design_id: string | null
          design_version_id: string | null
          id: string
          key_id: string | null
          kind: string
          options: Json | null
          project_id: string
          purged_at: string | null
          recipient_list_id: string | null
          row_count: number
          status: string
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'batches'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_invite: {
        Args: { role: string; team_id: string }
        Returns: {
          expires_at: string
          invite_id: string
          token: string
        }[]
      }
      create_recipient_list: {
        Args: {
          columns: Json
          field_map?: Json
          id?: string
          name: string
          project_id: string
          rows?: Json
          source?: Json
        }
        Returns: {
          columns: NonNullable<Json>
          created_at: string
          field_map: NonNullable<Json>
          id: string
          name: string
          photo_count: number
          project_id: string
          purged_at: string | null
          row_count: number
          source: Json | null
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'recipient_lists'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_team: {
        Args: { id?: string; name: string }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'teams'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_asset: { Args: { asset_id: string }; Returns: string[] }
      delete_batch: { Args: { batch_id: string }; Returns: string[] }
      delete_folder: { Args: { folder_id: string }; Returns: string[] }
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined }
      delete_project: { Args: { project_id: string }; Returns: string[] }
      delete_recipient_list: { Args: { list_id: string }; Returns: string[] }
      delete_recipient_photos: { Args: { photo_ids: string[] }; Returns: string[] }
      delete_recipient_rows: { Args: { row_ids: string[] }; Returns: number }
      directory_reconcile: {
        Args: { team_ids: string[]; token: string }
        Returns: {
          member_ids: string[]
          state: string
          team_id: string
        }[]
      }
      import_design: {
        Args: { document: Json; id?: string; name: string; project_id: string; versions?: Json }
        Returns: {
          created_at: string
          document: NonNullable<Json>
          id: string
          name: string
          project_id: string
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'designs'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      invite_preview: {
        Args: { token: string }
        Returns: {
          expires_at: string
          role: string
          status: string
          team_id: string
          team_name: string
        }[]
      }
      keep_alive: { Args: Record<PropertyKey, never>; Returns: string }
      orphan_files: { Args: { team_id: string }; Returns: string[] }
      put_recipient_photos: { Args: { list_id: string; photos: Json }; Returns: Json }
      release_design_lock: { Args: { design_id: string }; Returns: boolean }
      release_files: { Args: { hashes: string[]; team_id: string }; Returns: string[] }
      renew_design_lock: {
        Args: { design_id: string }
        Returns: {
          acquired_at: string
          design_id: string
          expires_at: string
          holder: string
          team_id: string
        }
        SetofOptions: {
          from: '*'
          to: 'design_locks'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      replace_recipient_rows: {
        Args: { list_id: string; rows: Json }
        Returns: {
          columns: NonNullable<Json>
          created_at: string
          field_map: NonNullable<Json>
          id: string
          name: string
          photo_count: number
          project_id: string
          purged_at: string | null
          row_count: number
          source: Json | null
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'recipient_lists'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      restore_design_version: {
        Args: { version_id: string }
        Returns: {
          created_at: string
          document: NonNullable<Json>
          id: string
          name: string
          project_id: string
          team_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'designs'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_invite: { Args: { invite_id: string }; Returns: boolean }
      save_design_version: {
        Args: { design_id: string; label?: string }
        Returns: {
          created_at: string
          design_id: string
          document: NonNullable<Json>
          id: string
          label: string | null
          number: number
          reason: string
          team_id: string
        }
        SetofOptions: {
          from: '*'
          to: 'design_versions'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      team_limits: {
        Args: Record<PropertyKey, never>
        Returns: {
          members: number
          owned_teams: number
          recipient_rows: number
          storage_bytes: number
        }[]
      }
      transfer_ownership: { Args: { team_id: string; user_id: string }; Returns: undefined }
      update_recipient_row: {
        Args: { row_id: string; values: Json }
        Returns: {
          id: string
          list_id: string
          position: number
          team_id: string
          values: NonNullable<Json>
        }
        SetofOptions: {
          from: '*'
          to: 'recipient_rows'
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
