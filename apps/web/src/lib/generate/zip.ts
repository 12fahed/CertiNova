import { Zip, ZipPassThrough } from 'fflate'
import type { OutputSink } from './sinks.ts'

/**
 * Streams a ZIP into a sink, one entry after another. Entries are stored, not deflated: PDFs and
 * PNGs are compressed already. ZIP64 applies past 65,535 entries or 4 GiB.
 */
export class ZipStreamWriter {
  private readonly zip: Zip
  private readonly pending: Uint8Array[] = []
  private readonly ended: Promise<void>
  private failure: Error | null = null
  private entries = 0

  constructor(
    private readonly sink: Pick<OutputSink, 'write'>,
    /** Entry dates, so the same files give the same archive. */
    private readonly mtime: Date = new Date(Date.UTC(2000, 0, 1)),
  ) {
    let end: () => void = () => {}
    this.ended = new Promise((resolve) => (end = resolve))
    this.zip = new Zip((error, chunk, final) => {
      if (error) this.failure = error
      else this.pending.push(chunk)
      if (final || error) end()
    })
  }

  get count(): number {
    return this.entries
  }

  async add(name: string, bytes: Uint8Array): Promise<void> {
    const entry = new ZipPassThrough(name)
    entry.mtime = this.mtime
    this.zip.add(entry)
    entry.push(bytes, true)
    this.entries++
    await this.flush()
  }

  async finish(): Promise<void> {
    this.zip.end()
    await this.ended
    await this.flush()
  }

  private async flush(): Promise<void> {
    if (this.failure) throw this.failure
    while (this.pending.length > 0) await this.sink.write(this.pending.shift()!)
  }
}
