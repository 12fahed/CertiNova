# CertiNova signed record, version 1

- Status: **Frozen.** Version 1 never changes. See [§13 Versioning](#13-versioning).
- Reference implementation: `@certinova/record` (MIT), this package.
- Test vectors: [`test-vectors/v1.json`](test-vectors/v1.json).

Every CertiNova certificate carries a small signed record. Anyone can check the record from the
certificate alone, offline except for the issuer's public key. This document describes the record
precisely enough to write an independent verifier.

The key words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119. Byte values are hexadecimal.
`||` is byte concatenation. `SHA-256(x)[0..n]` is the first `n` bytes of the digest.

## 1. Overview

```
record   = deterministic CBOR map (§3, §4)
message  = ASCII "certinova:v1:" || record
sig      = Ed25519(issuer private key, message)              (§6)
url      = "https://" origin "/#" base64url(record) "." base64url(sig)   (§7)
```

The URL goes into the QR code printed on the certificate, and into the PDF or PNG file (§10).

## 2. Issuer keys

- Issuers sign with Ed25519 (RFC 8032). The public key is the raw 32-byte encoding.
- The **key ID** is `SHA-256(public key)[0..8]`: 8 bytes.
- A verifier gets the public key for a key ID from the CertiNova directory or any other trusted
  source. How keys are published and revoked is out of scope for this document.

## 3. Record fields

The record is a CBOR map with text keys. All keys are single ASCII words chosen to be short.

| Key  | CBOR type       | Required          | Meaning                                                                   |
| ---- | --------------- | ----------------- | ------------------------------------------------------------------------- |
| `v`  | uint            | yes               | Format version. Always `1`.                                               |
| `id` | bytes, 16       | yes               | Random certificate ID.                                                    |
| `k`  | bytes, 8        | yes               | Issuer key ID (§2).                                                       |
| `t`  | uint            | yes               | Issue date: whole days since 1970-01-01 UTC.                              |
| `n`  | text, non-empty | one of `n` or h+s | Recipient name as printed.                                                |
| `h`  | bytes, 16       | with `s`          | Privacy mode name hash (§5).                                              |
| `s`  | bytes, 8        | with `h`          | Privacy mode salt (§5).                                                   |
| `p`  | text, non-empty | yes               | Project (batch) title.                                                    |
| `f`  | map text → text | no                | Design placeholder values other than the name. Omitted when empty.        |
| `x`  | uint            | no                | Expiry date: whole days since 1970-01-01 UTC. `x ≥ t`.                    |
| `d`  | bytes, 16       | no                | Design hash: `SHA-256(published design snapshot bytes)[0..16]`.           |
| `z`  | uint, value `1` | no                | Sample flag. Present with value 1 only on test exports; otherwise absent. |

Rules:

- Exactly one of: `n`, or `h` and `s` together.
- No other keys. Unknown keys are an error in version 1.
- Canonical absence: an empty `f` map, `z = 0` and a missing `x` or `d` are all expressed by
  leaving the key out. A record that contains `f` as an empty map, or `z` with any value other
  than 1, is invalid. This keeps one byte form per record.
- Text values in `n`, `p` and `f` are stored as the issuer typed them (no normalisation). They MAY
  contain any Unicode scalar values.
- Day numbers: `floor(unix_time_ms / 86 400 000)`. Day 0 is 1970-01-01. Dates before 1970 cannot
  be expressed.

## 4. Encoding: deterministic CBOR

The record uses a strict subset of CBOR (RFC 8949) in core deterministic encoding (§4.2.1).

### 4.1 Allowed items

| Major type | Use                                         |
| ---------- | ------------------------------------------- |
| 0          | Unsigned integer, at most 2^53 − 1          |
| 2          | Byte string, definite length                |
| 3          | Text string, definite length, valid UTF-8   |
| 5          | Map, definite length, keys are text strings |

Major types 1 (negative integer), 4 (array), 6 (tag) and 7 (floats, simple values, break) MUST
NOT appear.

### 4.2 Deterministic rules

1. Integers and lengths use the shortest form: argument `< 24` in the initial byte; `< 2^8` with
   additional info 24; `< 2^16` with 25; `< 2^32` with 26; otherwise 27.
2. No indefinite lengths (additional info 31).
3. Map keys are sorted by the bytewise lexicographic order of their **encoded** form (head
   included). For text keys this means shorter keys first, then bytewise. No duplicate keys.
4. The record is exactly one CBOR item: no bytes after it.

For version 1 the complete key order is:

```
d  (61 64)   f  (61 66)   h  (61 68)   k  (61 6b)   n  (61 6e)   p  (61 70)
s  (61 73)   t  (61 74)   v  (61 76)   x  (61 78)   z  (61 7a)   id (62 69 64)
```

Note that `id` sorts **last**, after every one-letter key, although `"id" < "k"` as plain strings.

Inside `f`, keys follow the same rule.

### 4.3 Strict decoding

A decoder MUST reject, with the error code shown (§12):

| Input                                                     | Code                                        |
| --------------------------------------------------------- | ------------------------------------------- |
| Input ends inside an item                                 | `cbor_truncated`                            |
| Integer or length not in shortest form                    | `cbor_non_canonical`                        |
| Indefinite length                                         | `cbor_indefinite_length`                    |
| Major type 1, 4, 6 or 7; a non-text map key               | `cbor_unsupported_type`                     |
| Additional info 28, 29 or 30; maps nested deeper than 4   | `cbor_malformed`                            |
| Integer above 2^53 − 1                                    | `cbor_int_out_of_range`                     |
| Text that is not valid UTF-8 (incl. overlong, surrogates) | `cbor_invalid_utf8`                         |
| Map key lower than or equal to the previous key           | `cbor_unsorted_keys` / `cbor_duplicate_key` |
| Bytes after the top-level item                            | `cbor_trailing_bytes`                       |

A decoder MUST NOT strip a leading U+FEFF from text strings. Together these rules make
`encode(decode(bytes)) == bytes` for every accepted input.

### 4.4 Schema validation

After decoding, a verifier MUST check the record in this order and stop at the first failure:

1. Top-level item is a map, else `record_not_map`.
2. `v` present, else `record_missing_field`. `v` is the uint 1, else `record_unsupported_version`.
3. Every key is one of §3, else `record_unknown_key`.
4. `id`, `k`, `t`, `p` present (`record_missing_field`), of the right type
   (`record_invalid_field`) and length (`record_invalid_length`). `p` non-empty
   (`record_invalid_field`).
5. Recipient: `n` with `h` or `s` → `record_name_conflict`. Neither → `record_missing_field`.
   Only one of `h`, `s` → `record_incomplete_privacy`. Then type and length as above; `n`
   non-empty.
6. `f`: a map (`record_invalid_field`), not empty (`record_empty_fields`), all values text
   (`record_invalid_field`).
7. `x`: a uint (`record_invalid_field`) with `x ≥ t` (`record_expiry_before_issue`).
8. `d`: bytes (`record_invalid_field`) of 16 bytes (`record_invalid_length`).
9. `z`: absent or the uint 1, else `record_invalid_sample_flag`.

Each invalid test vector has exactly one defect, so the order only matters for inputs with
several defects.

## 5. Privacy mode

In privacy mode the record holds a salted hash instead of the name. Someone who knows the name can
confirm it; someone who only has the certificate cannot read it.

```
s = 8 random bytes (CSPRNG), new for every record
h = SHA-256(s || UTF-8(normalise(name)))[0..16]
```

`normalise(name)` applies, in order:

1. Unicode Normalization Form C (NFC).
2. Remove leading and trailing whitespace.
3. Lower case with the Unicode default full case mapping `toLowercase(X)` (Unicode §3.13),
   locale independent, including the `Final_Sigma` context. This is what ECMAScript
   `String.prototype.toLowerCase`, Python `str.lower` and Java `toLowerCase(Locale.ROOT)` do.
   For example `İ` (U+0130) becomes `i̇` (U+0069 U+0307), and `ΟΔΥΣΣΕΥΣ` becomes `οδυσσευς`.
4. Replace every run of whitespace with one U+0020 SPACE.

"Whitespace" is exactly: U+0009–U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028,
U+2029, U+202F, U+205F, U+3000 and U+FEFF. That is Unicode `White_Space` plus U+FEFF.

To check a typed name, compute `h'` with the record's `s` and compare with `h`. A plain-mode record
(`n`) is matched by comparing `normalise(n)` with `normalise(typed name)`.

The test vectors include NFD input, non-breaking and ideographic spaces, Turkish dotted I, Greek
final sigma, German ß and Devanagari.

## 6. Signature

```
message   = 63 65 72 74 69 6e 6f 76 61 3a 76 31 3a  ("certinova:v1:")  || record bytes
signature = Ed25519-Sign(private key, message)       (RFC 8032 §5.1.6, pure Ed25519, 64 bytes)
```

The prefix binds the signature to this format and version. A signature over the bare CBOR, or
with any other prefix, is invalid.

Verification follows RFC 8032 §5.1.7. Verifiers SHOULD reject a signature whose `S ≥ L` and
non-canonical point encodings (the reference implementation uses the strict, non-ZIP-215 mode).
Honest signers never produce such signatures.

The verifier MUST check that the record's `k` equals the key ID of the public key it verifies
with (`key_id_mismatch`). The signature is checked over the exact received bytes; never
re-encode before verifying.

## 7. Verify URL

```
https://<verify-origin>/#<base64url(record)>.<base64url(signature)>
```

- `<verify-origin>` is the issuer's chosen verify site, for example `verify.example`. It is a
  parameter, never fixed in the format. The path is `/`, with no query.
- base64url is RFC 4648 §5 **without padding**. Decoders MUST reject `=`, characters outside
  `A–Z a–z 0–9 - _`, a length of `4n + 1` and non-zero unused bits in the last character
  (`base64url_invalid`). So each byte string has one text form.
- The fragment is never sent to the server by browsers, so verification leaks no recipient data.

Parsing accepts a full URL (everything after the first `#`), a string starting with `#`, or a bare
fragment. The fragment must be exactly two non-empty parts separated by one `.`
(`url_malformed`). A verifier MAY ignore the origin; trust comes from the signature, not the host.

### 7.1 Size limits

The QR code holds the whole URL. Measured in UTF-8 bytes of the full URL:

| Size             | Status  | Meaning                                       |
| ---------------- | ------- | --------------------------------------------- |
| ≤ 700 bytes      | `ok`    |                                               |
| 701 – 1200 bytes | `warn`  | Dense QR code. Warn the designer.             |
| > 1200 bytes     | `block` | Too dense to scan reliably. Refuse to export. |

A typical record without placeholders gives a URL of about 220 bytes plus the origin length.

## 8. Short printed ID

A human-friendly ID printed on the certificate:

- Take the first 5 bytes (40 bits) of `id`, big-endian.
- Encode as 8 Crockford base32 symbols, 5 bits each, most significant first. Alphabet:
  `0123456789ABCDEFGHJKMNPQRSTVWXYZ`.
- Format as `XXXX-XXXX`.

Parsing user input: remove hyphens and whitespace, upper-case, map `I` and `L` to `1` and `O` to
`0`. The result MUST be 8 alphabet symbols (`U` is not in the alphabet), else `short_id_invalid`.

The short ID is for lookup and reading aloud. It is not unique and proves nothing by itself.

## 9. Verification procedure

Given a URL or fragment:

1. Parse the URL (§7): `url_malformed`, `base64url_invalid`.
2. Decode and validate the record (§4.3, §4.4).
3. Look up the issuer public key for `k`. Not found: `unknown_key`. The record holds only the key
   ID, so a signature from an unregistered key cannot be checked. Verifiers MUST NOT show such a
   certificate as valid. Show it as "issuer not registered, cannot be checked".
4. Signature length 64 (`signature_bad_length`), public key length 32 (`public_key_invalid`),
   key ID matches (`key_id_mismatch`).
5. Verify the signature over `"certinova:v1:" || record` (`signature_invalid`).
6. The application then checks revocation, the expiry `x` against today, and shows a clear
   "sample" notice if `z` is present. These are not format errors.

## 10. Embedding in files

The full verify URL (§7) is embedded in exported files, so a verifier can read the record from a
file without scanning the QR code.

### 10.1 PNG

- One `iTXt` chunk (PNG spec §11.3.4.5) with keyword `certinova`, compression flag 0, compression
  method 0, empty language tag, empty translated keyword, and the URL as UTF-8 text.

  ```
  "certinova" 00 | 00 | 00 | (empty) 00 | (empty) 00 | URL
  ```

- Writers place it before the first `IDAT` chunk and replace any existing `certinova` chunk. CRC
  is the standard PNG CRC-32 over chunk type and data.
- Readers MUST check every chunk CRC (`png_crc_mismatch`) and the chunk structure (`png_invalid`).
  No `certinova` chunk: `embed_not_found`. More than one: `embed_multiple`. Compressed text or
  invalid UTF-8: `embed_invalid`.

### 10.2 PDF

The URL is stored twice:

1. **XMP metadata.** The document catalog's `/Metadata` entry points to a metadata stream
   (`/Type /Metadata /Subtype /XML`) **without any filter**, so its bytes appear verbatim in the
   file. The packet contains exactly this property, with this prefix:

   ```xml
   <rdf:Description rdf:about="" xmlns:certinova="urn:certinova:xmp:1#">
   <certinova:record>https://verify.example/#…</certinova:record>
   </rdf:Description>
   ```

   The prefix `certinova` and the element form are part of the format; readers look for the
   literal bytes `<certinova:record>` … `</certinova:record>`. The value is XML-escaped.

2. **Info dictionary.** The trailer `/Info` dictionary has the key `/CertiNovaRecord` with the URL
   as a PDF text string. Writers use a literal string `( … )` of ASCII and save the file without
   object streams, so the entry is not compressed.

Readers scan the raw file bytes for both forms:

- every `<certinova:record>…</certinova:record>` element (trimmed, XML entities resolved);
- every `/CertiNovaRecord` name that ends at a PDF delimiter or whitespace, followed by a literal
  string (with escapes, §7.3.4.2 of ISO 32000-1) or a hex string; single-byte strings must be
  ASCII, and UTF-16BE strings with a `FE FF` BOM are accepted.

All values found MUST be printable ASCII (`embed_invalid`) and MUST be identical (else
`embed_multiple`). Several identical copies are fine (for example after an incremental update).
None found: `embed_not_found`.

Tools that re-save a PDF may compress the metadata or move the Info dictionary into an object
stream. Extraction is then not possible by byte scan; the QR code still works.

## 11. Security notes

- The record proves that the issuer's key signed these values. It does not prove that the person
  holding the certificate is the recipient. Privacy mode lets a checker confirm a name they
  already know.
- An 8-byte salt and a 16-byte hash stop simple lookup tables but not a guess of a known name:
  names are low-entropy. Privacy mode hides names from casual readers, not from someone who
  already suspects a name.
- Key IDs are 64 bits. They select a key; they are not a security boundary. The verifier always
  checks the signature with the full public key.
- Sample records (`z = 1`) are signed with a throwaway key that is never registered, so their
  signature cannot be checked (§9 step 3). Verifiers MUST show any record with `z = 1` as a sample
  and never as valid, whatever the key lookup returns.

## 12. Error codes

Stable string codes. New versions of the library may add codes; existing codes never change
meaning.

| Code                         | Meaning                                      |
| ---------------------------- | -------------------------------------------- |
| `cbor_truncated`             | Input ends inside an item                    |
| `cbor_malformed`             | Reserved additional info or nesting too deep |
| `cbor_non_canonical`         | Integer or length not in shortest form       |
| `cbor_indefinite_length`     | Indefinite-length item                       |
| `cbor_unsupported_type`      | Item type outside the subset, non-text key   |
| `cbor_int_out_of_range`      | Integer above 2^53 − 1                       |
| `cbor_invalid_utf8`          | Text is not valid UTF-8                      |
| `cbor_unsorted_keys`         | Map keys out of order                        |
| `cbor_duplicate_key`         | Map key repeated                             |
| `cbor_trailing_bytes`        | Bytes after the record                       |
| `record_not_map`             | Top-level item is not a map                  |
| `record_unsupported_version` | `v` is not 1                                 |
| `record_unknown_key`         | Key not defined in version 1                 |
| `record_missing_field`       | Required key missing                         |
| `record_invalid_field`       | Wrong type or empty text                     |
| `record_invalid_length`      | Byte string of the wrong length              |
| `record_name_conflict`       | Both `n` and `h`/`s`                         |
| `record_incomplete_privacy`  | `h` without `s` or `s` without `h`           |
| `record_expiry_before_issue` | `x < t`                                      |
| `record_invalid_sample_flag` | `z` present with a value other than 1        |
| `record_empty_fields`        | `f` present but empty                        |
| `signature_invalid`          | Signature does not verify                    |
| `signature_bad_length`       | Signature is not 64 bytes                    |
| `public_key_invalid`         | Public key is not 32 bytes                   |
| `key_id_mismatch`            | `k` does not match the public key            |
| `unknown_key`                | No public key known for `k`                  |
| `url_malformed`              | Not `<record>.<signature>`                   |
| `url_invalid_origin`         | Verify origin is not a bare http(s) origin   |
| `base64url_invalid`          | Bad base64url                                |
| `short_id_invalid`           | Short ID input is not 8 valid symbols        |
| `png_invalid`                | Not a well-formed PNG                        |
| `png_crc_mismatch`           | A PNG chunk CRC is wrong                     |
| `embed_not_found`            | No embedded record in the file               |
| `embed_multiple`             | Conflicting embedded records                 |
| `embed_invalid`              | Embedded record cannot be read               |
| `revocations_invalid`        | Revocation list breaks a rule of Appendix A  |
| `revocations_bad_version`    | Revocation list `v` is not 1                 |
| `revocations_unknown_signer` | List not signed by a pinned directory key    |

## 13. Versioning

- Version 1, as written here, is frozen: its bytes, keys, rules, prefix and URL form never change.
  Certificates issued today must verify forever.
- A later version gets a new `v` value **and** a new signature prefix (`certinova:v2:`, …), so a
  signature can never be valid under two versions.
- A version 1 verifier rejects any other `v` with `record_unsupported_version`. Newer verifiers
  keep accepting version 1.
- Corrections to this document may clarify wording but never change which inputs are valid.

## 14. Test vectors

[`test-vectors/v1.json`](test-vectors/v1.json) contains:

- `keys`: Ed25519 seeds, public keys and key IDs.
- `valid`: records with the decoded field view, CBOR hex, signature hex, URL (origin
  `https://verify.example`), URL size, short ID, and for privacy cases names that must and must
  not match.
- `invalid`: one defect each, as a URL fragment, with the expected error code. Malformed CBOR
  still carries a valid signature over its bytes, so the expected code does not depend on whether
  a verifier checks the signature or the CBOR first. Resolve keys from `keys` by key ID.
- `names`: name normalisation and hash cases.
- `shortIds`: short ID input parsing cases (`parsed: null` means `short_id_invalid`).

The file is generated by `scripts/generate-vectors.ts` from fixed seeds, IDs and salts.

## 15. Worked example

The `plain` vector, issuer key ID `451275f2299c5134`, issued on day 20788 (2026-12-01):

```
a6                                      map, 6 entries
   61 6b                                "k"
   48 451275f2299c5134                  bytes(8)
   61 6e                                "n"
   6c 416461204c6f76656c616365          "Ada Lovelace"
   61 70                                "p"
   78 19 496e74726f64756374696f6e20     "Introduction to Computing" (25 bytes)
         746f20436f6d707574696e67
   61 74                                "t"
   19 5134                              20788
   61 76                                "v"
   01                                   1
   62 6964                              "id"
   50 acb7d14243eacebc4bb641234b0a223b  bytes(16)
```

Short ID: `NJVX-2GJ3`. URL (223 bytes):

```
https://verify.example/#pmFrSEUSdfIpnFE0YW5sQWRhIExvdmVsYWNlYXB4GUludHJvZHVjdGlvbiB0byBDb21wdXRpbmdhdBlRNGF2AWJpZFCst9FCQ-rOvEu2QSNLCiI7.jPxdj8WYW1NXxVUa0hpbyUiQ7jNgsNqrcDhaJLjBL6MJOuCQI5CBYYxpqnQwDcmdl9Ex0Bp_IYjmXJPNv1V9Ag
```

## Appendix A. Signed revocation lists, version 1

The directory publishes one revocation list per issuer key at `GET /v1/keys/<key ID hex>/revocations`
(`Content-Type: application/cbor`). The directory signs each list with its own Ed25519 key. A
verifier pins that key (fetched once from `GET /v1/directory-key`, or shipped with the verifier),
so a list stays checkable when it is cached or passed on by others. Issuers never sign lists, and
the directory never signs certificates.

This appendix is not part of the frozen record format: it may gain versions on its own.

### A.1 Encoding

Both maps use the deterministic CBOR subset of §4.

```
list      = map {
  "i": bytes(8)   directory key ID: SHA-256(directory public key)[0..8]
  "k": bytes(8)   issuer key ID (§2) the list belongs to
  "r": bytes(16n) revoked certificate IDs (`id`), concatenated, sorted ascending bytewise, no repeats
  "s": uint       sequence number: grows whenever the list changes
  "t": uint       time of the last change, seconds since 1970-01-01 UTC
  "v": uint       format version, always 1
}
message   = ASCII "certinova:revocations:v1:" || list bytes
signature = Ed25519(directory private key, message)        (64 bytes)
envelope  = map { "l": bytes(list bytes), "s": bytes(signature) }
```

The served body is the envelope. Key order follows §4.2: `i k r s t v` in the list and `l s` in the
envelope. An empty list has `r` as an empty byte string. Lists of the same key with the same
sequence number are byte-identical.

### A.2 Verification

1. Decode the envelope strictly (§4.3, depth 1). It is a map with exactly `l` and `s`, both byte
   strings, else `revocations_invalid`. `s` is 64 bytes, else `signature_bad_length`.
2. Decode `l` strictly. `v` is 1, else `revocations_bad_version`. Only the keys of A.1, with
   their types; `i` and `k` 8 bytes; `r` a multiple of 16 bytes with IDs strictly ascending; else
   `revocations_invalid`.
3. Pick the pinned directory key whose key ID equals `i`, else `revocations_unknown_signer`.
4. Verify the signature over the prefixed message (§6 rules, strict), else `signature_invalid`.
5. When the caller asked for a key, `k` must equal it, else `key_id_mismatch`.

A certificate is revoked when its `id` is in `r`. A verifier MAY keep the highest sequence number
it has seen per key and refuse an older list. The reference implementation is
`verifyRevocationList` in this package.
