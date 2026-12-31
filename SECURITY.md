# Security policy

## Supported versions

CertiNova version 2 is in development on the `main` branch. We fix security problems on `main` only.

The old version 1 code is archived. We do not fix it.

| Version            | Supported |
| ------------------ | --------- |
| 2.x (`main`)       | Yes       |
| 1.x and older code | No        |

## How CertiNova is protected

- [Threat model](docs/security/threat-model.md): assets, trust boundaries, attackers, mitigations
  and known open findings.
- [Security headers](docs/security/headers.md): the Content Security Policy and other headers on
  the web app, the verify page and the site.

## Report a vulnerability

Do not report a security problem in a public issue, a pull request or Discord.

1. Go to the [Security tab](https://github.com/12fahed/CertiNova/security) of this repository.
2. Click **Report a vulnerability**.
3. Fill in the form. Give:
   - The affected part, for example `packages/record`, the verify page, the directory Worker or Cloud Sync.
   - The steps to reproduce the problem.
   - The effect, for example a forged certificate that shows as verified, or recipient data that another user can read.
   - A proof of concept, if you have one.

Only the maintainers can see your report.

## What happens next

- We reply within 7 days.
- We confirm the problem and agree on a fix date with you.
- We fix the problem and publish a GitHub security advisory.
- We name you in the advisory, unless you ask us not to.

Please give us time to release a fix before you tell anyone else about the problem.

## Scope

These problems are in scope:

- A certificate with a changed or false record that the verify page shows as verified.
- A way to sign, revoke or publish for an issuer without that issuer's key.
- Recipient data that leaves the device when Cloud Sync is off.
- A bypass of row-level security or roles in Cloud Sync.
- Script injection in the app, the verify page or the site.
- Leaked secrets in this repository.

These problems are out of scope:

- Attacks that need full control of the user's device or browser.
- Denial of service by high request volume.
- Social engineering of maintainers or users.
- Reports from automated scanners with no proven effect.
