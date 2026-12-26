import type { DesignDocument } from '@certinova/render'

export const VERIFY_QR_UNAVAILABLE_SUFFIX = ' (needs sign-in)'

/**
 * Where verifiable certificates are not available, verify QR codes stay in the design but hidden,
 * so the layout keeps its place for them and nothing asks for a verify URL. A plain QR is not a
 * substitute: it needs content, and any content we picked would be a code that verifies nothing.
 */
export function hideVerifyQrs(doc: DesignDocument): DesignDocument {
  if (!doc.elements.some((e) => e.type === 'qr' && e.kind === 'verify' && !e.hidden)) return doc
  return {
    ...doc,
    elements: doc.elements.map((element) =>
      element.type === 'qr' && element.kind === 'verify' && !element.hidden
        ? {
            ...element,
            hidden: true,
            name: `${element.name}${VERIFY_QR_UNAVAILABLE_SUFFIX}`.slice(0, 200),
          }
        : element,
    ),
  }
}

export const VERIFY_QR_SIGN_IN = 'Sign in to show the verification QR'

/** Checks an edit before it is applied. Returns why it is refused, or null. */
export type DocumentGuard = (previous: DesignDocument, next: DesignDocument) => string | null

function visibleVerifyQrs(doc: DesignDocument): Set<string> {
  return new Set(
    doc.elements
      .filter((e) => e.type === 'qr' && e.kind === 'verify' && !e.hidden)
      .map((e) => e.id),
  )
}

/**
 * Without verifiable certificates no edit may show a verification QR: not unhiding one, adding
 * one or pasting one. Codes that were already visible stay as they are.
 */
export function verifyQrGuard(verifiable: () => boolean): DocumentGuard {
  return (previous, next) => {
    if (verifiable()) return null
    const before = visibleVerifyQrs(previous)
    for (const id of visibleVerifyQrs(next)) if (!before.has(id)) return VERIFY_QR_SIGN_IN
    return null
  }
}
