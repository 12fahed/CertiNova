---
title: Terms of use
description: The rules for using CertiNova's hosted services, what issuers are responsible for, and the limits of our responsibility.
sidebar: false
prev: false
next: false
editLink: false
---

<!--
  LEGAL REVIEW NEEDED before launch. These terms were written in plain English to match the system
  as built; they have not been reviewed by a lawyer. The governing law is a placeholder: set
  `jurisdiction` (and `effectiveDate`) in docs/.vitepress/data/legal.ts.
-->

<script setup>
import { legal } from './.vitepress/data/legal'
</script>

# Terms of use

Effective {{ legal.effectiveDate }}.

These terms cover the CertiNova services run by {{ legal.operator }} ("we"): the web app, the verify page, the CertiNova directory, team workspaces, the desktop app and this website. By using them, you agree to these terms. Our [privacy policy](/privacy) explains how we handle data.

## Free and open source

CertiNova is free. The source code is open under the [GNU Affero General Public License 3.0](github:/blob/main/LICENSE), and the record library under the MIT licence. Those licences cover the code. You can run your own copy under them. These terms cover the services we run.

## Accounts

You don't need an account for plain certificates. For team workspaces and verifiable certificates, you need one.

- Give a real email address and keep your password and devices safe.
- One account is for one person. Don't share it.
- You're responsible for what happens under your account.

## Your content

You keep the rights to your designs, lists and other content. In a team workspace, you let us store and process that content only to run CertiNova for your team.

Only upload templates, images and fonts you have the right to use. If you publish a design to the verify page, you confirm that you may share its fonts and images publicly, and you understand that anyone can download it.

## Recipient data

When you upload recipients' names, photos or other details, you decide what to upload and why. You are responsible for having the right to use that data, for telling recipients how you use it where the law requires, and for deleting it when you no longer need it. In a team, the team's owners are responsible for the recipient data the team holds. We store it for you and don't use it for anything else.

## Issuing certificates

A verifiable certificate says that your team issued it. You are responsible for every certificate your keys sign.

- **Be truthful.** Don't issue fake or misleading certificates, such as certificates for courses that didn't happen or for people who didn't earn them.
- **Be yourself.** Don't pretend to be another person or organisation, in your team name, your designs or anywhere else.
- **Verify only your own domains.** Add a domain only if you control it.
- **Look after your keys.** Retire keys you no longer use. If a key may be in the wrong hands, mark it compromised straight away.
- **Fix mistakes.** Revoke certificates that were issued in error or are no longer valid.

## Acceptable use

Don't use CertiNova to:

- break the law, or help others break it;
- deceive people, including with fake certificates, fake issuers or forged verify links;
- send false or abusive reports about issuers;
- upload malware, or content that is illegal or infringes others' rights;
- attack, overload or probe the service, or get around its limits, rate limits or access controls;
- get at data that isn't yours.

## Limits

Team workspaces have limits, such as 10 members, 200 MB of files and 50,000 recipient rows per team, and 3 teams per account. We may change limits to keep the service free and working for everyone.

## Suspension and removal

If we believe someone is breaking these terms, we may, without notice:

- remove or hide a team from the directory, such as its name, domains or published designs;
- mark its keys so that the verify page no longer shows its certificates as valid;
- suspend or delete the account or the team.

Where we can, we'll explain why and let you respond. You can stop using CertiNova at any time.

## Usage counts

CertiNova counts generated certificates and app opens anonymously, and this can't be turned off. See [What CertiNova counts](/privacy/usage).

## No warranty

CertiNova is provided "as is" and "as available", without any warranty, express or implied, including that it is fit for a purpose, free of errors or always available. Keep your own copies of what matters: export backups and keep the certificates you make.

## Limitation of liability

As far as the law allows, we are not liable for any indirect, incidental or consequential loss, or for loss of data, profits or reputation, from using or not being able to use CertiNova. Because CertiNova is free, our total liability for anything else is limited to zero. Nothing in these terms limits liability that can't be limited by law.

## Changes

We may change these terms. We'll update this page and its date, and list the change in the [changelog](/changelog). If you keep using CertiNova after a change, the new terms apply.

## Governing law

These terms are governed by the laws of {{ legal.jurisdiction }}, and disputes go to the courts of {{ legal.jurisdiction }}, unless the law where you live says otherwise.

## Contact

Questions about these terms: open an [issue on GitHub](github:/issues). Security problems: report them privately with a [GitHub security advisory](github:/security/advisories/new).
