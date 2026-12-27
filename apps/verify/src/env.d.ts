/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The directory Worker. Unset: nothing can be checked. */
  readonly VITE_DIRECTORY_URL?: string
  /**
   * The directory's revocation list key, pinned at build time: the base64url `publicKey` from
   * `GET /v1/directory-key`. Unset: revocations cannot be checked.
   */
  readonly VITE_DIRECTORY_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
