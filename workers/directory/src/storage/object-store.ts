import { AwsClient } from 'aws4fetch'

/** Opaque byte storage. Supabase Storage over S3 now, R2 later (ADR 015). */
export interface ObjectStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  get(key: string): Promise<Uint8Array | null>
  delete(key: string): Promise<void>
  /** Every key that starts with `prefix`. */
  list(prefix: string): Promise<string[]>
  /** Writes a stream of parts as one object without holding it all. Returns its size. */
  upload(key: string, parts: AsyncIterable<Uint8Array>, contentType: string): Promise<number>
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
  /** Multipart part size for `upload`. S3 needs at least 5 MiB for all but the last part. */
  readonly partSize?: number
}

const DEFAULT_PART_SIZE = 8 * 1024 * 1024

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

function xmlText(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(parseInt(entity.slice(2), 16))
    }
    if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(1), 10))
    return XML_ENTITIES[entity.toLowerCase()] ?? ''
  })
}

/** Text of every `<tag>` element. S3 answers are flat enough for this. */
function xmlValues(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map((m) => xmlText(m[1]!))
}

function concatParts(parts: readonly Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Path-style S3 requests, which Supabase Storage and R2 both accept. */
export class S3ObjectStore implements ObjectStore {
  readonly #client: AwsClient
  readonly #base: string
  readonly #fetch: typeof fetch
  readonly #partSize: number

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
    this.#partSize = options.partSize ?? DEFAULT_PART_SIZE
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

  async list(prefix: string): Promise<string[]> {
    const keys: string[] = []
    let token: string | null = null
    do {
      const query = new URLSearchParams({ 'list-type': '2', prefix })
      if (token) query.set('continuation-token', token)
      const response = await this.#send(null, { method: 'GET' }, query)
      if (!response.ok) throw new StorageError(`list failed with ${response.status}`)
      const xml = await response.text()
      keys.push(...xmlValues(xml, 'Key'))
      token =
        xmlValues(xml, 'IsTruncated')[0] === 'true'
          ? (xmlValues(xml, 'NextContinuationToken')[0] ?? null)
          : null
    } while (token)
    return keys
  }

  async upload(
    key: string,
    parts: AsyncIterable<Uint8Array>,
    contentType: string,
  ): Promise<number> {
    let buffered: Uint8Array[] = []
    let bufferedSize = 0
    let total = 0
    let uploadId: string | null = null
    const etags: string[] = []
    const flush = async () => {
      const body = concatParts(buffered, bufferedSize)
      buffered = []
      bufferedSize = 0
      uploadId ??= await this.#startMultipart(key, contentType)
      const query = new URLSearchParams({
        partNumber: String(etags.length + 1),
        uploadId,
      })
      const response = await this.#send(key, { method: 'PUT', body }, query)
      const etag = response.headers.get('etag')
      if (!response.ok || !etag)
        throw new StorageError(`upload part failed with ${response.status}`)
      etags.push(etag)
    }
    try {
      for await (const part of parts) {
        buffered.push(part)
        bufferedSize += part.length
        total += part.length
        if (bufferedSize >= this.#partSize) await flush()
      }
      if (uploadId === null) {
        await this.put(key, concatParts(buffered, bufferedSize), contentType)
        return total
      }
      if (bufferedSize > 0) await flush()
      await this.#completeMultipart(key, uploadId, etags)
      return total
    } catch (error) {
      if (uploadId !== null) {
        await this.#send(key, { method: 'DELETE' }, new URLSearchParams({ uploadId })).catch(
          () => undefined,
        )
      }
      throw error
    }
  }

  async #startMultipart(key: string, contentType: string): Promise<string> {
    const response = await this.#send(
      key,
      { method: 'POST', headers: { 'content-type': contentType } },
      new URLSearchParams({ uploads: '' }),
    )
    const id = response.ok ? xmlValues(await response.text(), 'UploadId')[0] : undefined
    if (!id) throw new StorageError(`multipart start failed with ${response.status}`)
    return id
  }

  async #completeMultipart(key: string, uploadId: string, etags: readonly string[]): Promise<void> {
    const escape = (value: string) =>
      value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const body =
      '<CompleteMultipartUpload>' +
      etags
        .map(
          (etag, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${escape(etag)}</ETag></Part>`,
        )
        .join('') +
      '</CompleteMultipartUpload>'
    const response = await this.#send(
      key,
      { method: 'POST', body, headers: { 'content-type': 'application/xml' } },
      new URLSearchParams({ uploadId }),
    )
    // S3 can answer 200 with an error document.
    const text = response.ok ? await response.text() : ''
    if (!response.ok || text.includes('<Error>')) {
      throw new StorageError(`multipart complete failed with ${response.status}`)
    }
  }

  async #send(key: string | null, init: RequestInit, query?: URLSearchParams): Promise<Response> {
    const path = key === null ? '' : `/${key.split('/').map(encodeURIComponent).join('/')}`
    // `uploads` is a bare flag in S3 queries; URLSearchParams would write `uploads=`.
    const search = query ? `?${query.toString().replace(/(^|&)uploads=(?=&|$)/, '$1uploads')}` : ''
    const url = `${this.#base}${path}${search}`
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

  async list(prefix: string): Promise<string[]> {
    return [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort()
  }

  async upload(
    key: string,
    parts: AsyncIterable<Uint8Array>,
    contentType: string,
  ): Promise<number> {
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const part of parts) {
      chunks.push(part.slice())
      size += part.length
    }
    this.objects.set(key, { bytes: concatParts(chunks, size), contentType })
    return size
  }
}
