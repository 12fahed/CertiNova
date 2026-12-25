# 004. Use one layout engine with two painters

- Status: Accepted
- Date: 2026-12-08

## Context

The editor shows a preview on a canvas. The output is a PDF. In the old versions, the preview and the output used different text code. Text wrapped in one place and not in the other, and font sizes did not match.

The browser canvas measures text with the system font stack. A PDF needs exact glyph metrics and embedded fonts. To get the same result, both outputs must use the same measurements.

Bulk batches have hundreds or thousands of certificates. Drawing them on the main thread freezes the UI.

## Decision

We use one layout engine in `packages/render`.
The engine loads fonts with fontkit, measures glyphs, wraps lines and fits text to boxes.
The engine returns a list of positioned glyph runs, images and shapes.
Two painters draw this list:

- The canvas painter draws the preview in the editor.
- The PDF painter draws vector PDF pages with pdf-lib and embeds font subsets.

We run layout and PDF painting in a pool of Web Workers.

## Consequences

- The preview and the PDF match, because they use the same positions.
- PDF text stays as vector text. Users can select and search it.
- We must ship font files to the client. The app cannot use system fonts that it cannot read.
- We own the text shaping code. Complex scripts (Arabic, Indic) need extra work in fontkit. English-only UI (ADR [013](013-support-english-only.md)) does not limit certificate text, so we must test other scripts.
- Workers add message cost. We send fonts and design data to each worker once per batch.
