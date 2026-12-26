import type { Background } from '@certinova/render'
import type { PageSize } from '@/lib/design/paper.ts'
import type { AssetStore } from '@/lib/render/asset-store.ts'
import {
  templateBackground,
  templatePageSize,
  type PreparedTemplate,
  type TemplatePageChoice,
} from './template.ts'

export type StoredTemplate =
  | { readonly ok: true; readonly background: Background; readonly size: PageSize }
  | { readonly ok: false; readonly message: string }

/** Checks the page size, then stores the file as a workspace template asset. */
export async function storeTemplate(
  assets: Pick<AssetStore, 'put'>,
  template: PreparedTemplate,
  choice: TemplatePageChoice,
  pdfPage = 0,
): Promise<StoredTemplate> {
  const size = templatePageSize(template, choice, pdfPage)
  if (!size.ok) return size
  const asset = await assets.put({
    kind: 'template',
    name: template.name,
    mime: template.mime,
    bytes: template.bytes,
  })
  return {
    ok: true,
    background: templateBackground(template, asset.sha256, pdfPage),
    size: size.size,
  }
}
