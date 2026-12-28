---
title: Privacy policy
description: What CertiNova keeps on your device, what team workspaces and the issuer directory store, who processes it, and your choices.
sidebar: false
prev: false
next: false
editLink: false
---

<!--
  LEGAL REVIEW NEEDED before launch. This policy was written to match the system as built; it has
  not been reviewed by a lawyer. Shared facts (operator, effective date, jurisdiction) live in
  docs/.vitepress/data/legal.ts. Keep it in step with privacy/usage.md and the apps.
-->

<script setup>
import { legal } from './.vitepress/data/legal'
</script>

# Privacy policy

Effective {{ legal.effectiveDate }}.

CertiNova is a free, open-source tool to make certificates in bulk and to verify them. It is run by {{ legal.operator }} ("we"). This policy explains what data CertiNova handles, where it goes and why. It covers the web app, the verify page, the CertiNova directory, the desktop app and this website.

The short version: your personal workspace stays on your device and we never see it. We never receive the certificates you make. Team workspaces and verifiable certificates need some data on our servers, and this page lists all of it.

## On your device

These stay in your browser (or, for the desktop app, on your computer). We can't see them:

- Your **personal workspace**: projects, folders, designs, uploaded templates, images and fonts, recipient lists and photos, and issued batches.
- The **certificates** you make. They are drawn on your device and saved where you choose. We never receive or store them, in personal or team workspaces.
- Your **signing keys**. The private key is made in your browser and never leaves it.
- **Backups** you export. They are files on your device, and they are not encrypted.

Files you import, such as CSV and Excel lists, are read on your device. When you read a **public Google Sheet**, your browser fetches it straight from Google, so Google sees that request.

## Accounts and team workspaces

You need an account for team workspaces and verifiable certificates. You can sign in with an email and password, with a one-time code or link sent by email, or with Google if it is offered.

When you have an account, we store:

- Your **email address**, your **display name**, and, if you sign in with Google, the name and profile picture Google shares.
- Your **teams**: team names, members and their roles, and invites. Invite links are stored only as a one-way hash.
- Everything in a **team workspace**: folders, projects, designs and their versions, templates, images, fonts, recipient lists and rows, recipient photos, issued batches and the rows they used, team settings, and who is editing a design.

Team data is visible to the team's members, as their role allows. It is stored with Supabase, our database provider, and protected so that only members can read it.

We use team data only to run CertiNova for your team. We don't sell it, use it for advertising, or look at it except to keep the service running, to fix a problem you report, or when the law requires it.

**Recipient data in team workspaces.** If you upload a list of recipients to a team, the team decides what to upload and is responsible for having the right to use it (see the [terms](/terms)). We store it for the team.

## The issuer directory

The CertiNova directory lets anyone check verifiable certificates. What it holds is **public by design**: anyone can look it up.

- Each team that issues verifiable certificates: its **team name** and its **verified domains**.
- The team's **public keys**, with when they were made, retired or marked compromised, and, when the directory retired a key itself, why: the team was deleted or the member who set it up left.
- **Revocation lists**: the IDs of revoked certificates and the reason code.
- **Published designs**, when an issuer chooses to show the certificate image on the verify page: the design, its images and its fonts. Never recipient names or photos.

The directory also keeps, not publicly: the device name given to each key and which account registered it (visible to the team's members), and which account published each design.

The directory doesn't hold certificates, recipient names or any other details of a certificate. Those stay in the certificate's link.

Once a day the directory asks the team database whether each issuer's team still exists and which accounts are its members, to retire keys of deleted teams and of members who left. Only account IDs are passed, never names or emails, and nothing is kept beyond the key's status.

## The verify page

The details of a certificate are in its verify link, after the `#`. Browsers never send that part to a server, and the verify page doesn't either. To check a certificate, the page asks the directory for:

- the issuer's public key, by its key ID,
- the issuer's revocation list, and
- the published design, by its hash, if there is one.

None of these requests holds the certificate's details. Scanned images and uploaded files are read on your device. The page keeps one thing in your browser's storage: the newest revocation list number it has seen for each issuer key (up to 200 keys), so an older list can't be passed off later. It is never sent anywhere.

If you choose **Add to LinkedIn**, the page opens LinkedIn with the certificate's title, issuer, dates, short ID and verify link, which includes the certificate's details. LinkedIn's privacy policy then applies.

**Reports.** If you report an issuer, we receive the issuer's key ID, the reason you pick and any message you write. A report holds no contact details. To limit abuse, it also keeps a hash of your IP address made with a key that changes every day and is then deleted, so the hash can't be linked back to you later. Issuers don't see reports.

## Usage counts

CertiNova counts generated certificates and app opens, anonymously, with a random install ID that isn't linked to you, your account or your team. Counting is always on. [What CertiNova counts](/privacy/usage) lists every field, why we collect it, and how long we keep it. The decision is in [ADR 019](github:/blob/main/docs/adr/019-count-usage-anonymously-per-install.md).

## Cloudflare

CertiNova runs on Cloudflare:

- **Hosting.** This website, the web app and the verify page are served by Cloudflare.
- **The directory and usage counts** run on Cloudflare Workers, with data in Cloudflare D1 databases.
- **Rate limiting.** To stop abuse, the directory counts requests per IP address using a hash of the address with a key that changes every day. These hashes are not stored. The directory's logs hold no IP addresses, tokens, account IDs, emails or report text.
- **Turnstile.** The sign-in, sign-up and password reset forms may use Cloudflare Turnstile to check that you're a person.
- **Web Analytics.** The pages of this website (not the web app or the verify page) use Cloudflare Web Analytics to count visits. It uses no cookies and doesn't track you across sites; we see only totals, such as page views and countries.

Like any web service, Cloudflare receives your IP address and the usual browser headers when you load a page or make a request. It handles them as our processor.

## Service providers

- **Cloudflare**: hosting, the directory, usage counts, rate limiting, Turnstile and Web Analytics.
- **Supabase**: accounts, team workspaces and their files, and published design files.
- **Our email provider**: sends sign-up confirmations, sign-in codes and links, and password reset emails.
- **Google**: only if you choose to sign in with Google, or read a Google Sheet.
- **GitHub**: hosts our code, issues and releases. When you contact us there, GitHub's privacy policy applies.

These providers process data for us under their own terms. Data may be processed in countries other than yours.

## How long we keep data

- **Your device:** until you delete it. See [Your data](/guide/your-data).
- **Account:** until you delete it in **Settings**. Deleting it removes your email, display name, sign-ins and team memberships, and the teams where you are the only member. While you are the only owner of a team that has other members, you must make someone else an owner, or delete the team, first.
- **Team workspaces:** until the team deletes the data or the team. Deleting a team deletes its projects, lists, batches and files.
- **Directory:** public keys, revocation lists and the team name stay so that certificates already issued can still be checked, even after a team or an account is deleted. The account ID kept with a key or a published design then no longer points to anyone. Teams can remove verified domains and published designs. Copies of published designs that others saved may live on.
- **Reports:** for as long as we need them to deal with abuse.
- **Usage counts:** raw events for 12 months, daily totals for good.

## Your choices and rights

- **See and export.** Personal workspaces export to `.certinova` backups. Team members see the team's data in the app.
- **Correct.** Edit your display name, designs and lists in the app.
- **Delete.** Delete a personal workspace on the **Your data** page, a team on the **Members** page, and your account in **Settings**. See [Delete your account](/guide/your-data#delete-your-account).
- **Remove old recipient data.** Personal workspaces can remove recipients after a number of days.
- **Usage counts** can't be turned off, but you can block them. See [Blocking it](/privacy/usage#blocking-it).

Depending on where you live, you may have more rights, such as to object or to complain to a data protection authority. Ask us and we'll help.

## Children

CertiNova is not meant for children to sign up. Schools and others may issue certificates to children; the issuer is responsible for that data.

## Changes

If we change this policy, we update this page and its date, and list the change in the [changelog](/changelog). If we ever add a usage field, we update [What CertiNova counts](/privacy/usage) first.

## Contact

CertiNova is run by {{ legal.operator }} on GitHub.

- **Questions and requests**: open an [issue on GitHub](github:/issues). If you can't delete your account in the app, ask here. Don't post personal details in a public issue; say what you need and we'll arrange a private way to confirm who you are.
- **Security problems:** report them privately with a [GitHub security advisory](github:/security/advisories/new). See [SECURITY.md](github:/blob/main/SECURITY.md).
