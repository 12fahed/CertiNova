import { AwsClient } from 'aws4fetch'

/** Opaque byte storage. Supabase Storage over S3 now, R2 later (ADR 015). */
export interface ObjectStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  get(key: string): Promise<Uint8Array | null>
  delete(key: string): Promise<void>
}

export class StorageError extends Error {
  override readonly name = 'StorageError'
}

export interface S3ObjectStoreOptions {
  readonly endpoint: string
  readonly region: string
  readonly bucket: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly fetch?: typeof fetch
}

/** Path-style S3 requests, which Supabase Storage and R2 both accept. */
export class S3ObjectStore implements ObjectStore {
  readonly #client: AwsClient
  readonly #base: string
  readonly #fetch: typeof fetch

  constructor(options: S3ObjectStoreOptions) {
    this.#client = new AwsClient({
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      service: 's3',
      region: options.region,
    })
    this.#base = `${options.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(options.bucket)}`
    // Wrapped: workerd throws "Illegal invocation" when the global fetch is called as a method.
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init))
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const response = await this.#send(key, {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': contentType },
    })
    if (!response.ok) throw new StorageError(`put failed with ${response.status}`)
  }

  async get(key: string): Promise<Uint8Array | null> {
    const response = await this.#send(key, { method: 'GET' })
    if (response.status === 404) return null
    if (!response.ok) throw new StorageError(`get failed with ${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  }

  async delete(key: string): Promise<void> {
    const response = await this.#send(key, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) {
      throw new StorageError(`delete failed with ${response.status}`)
    }
  }

  async #send(key: string, init: RequestInit): Promise<Response> {
    const url = `${this.#base}/${key.split('/').map(encodeURIComponent).join('/')}`
    try {
      const signed = await this.#client.sign(url, init)
      return await this.#fetch(signed)
    } catch (error) {
      throw new StorageError('object storage is unreachable', { cause: error })
    }
  }
}

/** In-memory store for tests and local runs without S3. */
export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>()

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(key, { bytes: bytes.slice(), contentType })
  }

  async get(key: string): Promise<Uint8Array | null> {
    return this.objects.get(key)?.bytes.slice() ?? null
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key)
  }
}
