# 013. Support English only

- Status: Accepted
- Date: 2026-12-08

## Context

Translation needs an i18n library, string keys in every component, a translation workflow and checks for missing strings. Each new feature then needs work in each language. The project has one maintainer and no translators.

The app UI and the certificate content are different. Users write their own text on certificates in any language.

## Decision

The app UI, the site, the docs and the verify page are in English only. This is permanent.
We do not add an i18n library or string keys.
Certificate content (text that the user types or imports) can be in any language and script.

## Consequences

- Simpler code and faster feature work.
- Users who do not read English may find the app harder to use.
- We must still support Unicode text on certificates: right-to-left scripts, complex shaping and many fonts (ADR [004](004-one-layout-engine-two-painters.md)).
- We close pull requests that add UI translations, and we point to this ADR.
