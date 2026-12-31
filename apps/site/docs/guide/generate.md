---
title: Generate and download
description: Issue a batch of certificates as PDFs or PNG images. File names, test exports, big batches, pausing, and downloading a batch again.
---

# Generate and download

The **Issue** step turns a design and a recipient list into a batch of certificates. Every certificate is drawn on your device. The files are never uploaded.

## Issue a batch

1. Under **What to issue**, pick the **Design** and the **Recipients** list.
2. Check the readiness note. It says whether all rows are ready, or offers to issue the ready rows now and the rest later. If you selected rows in the list, only those rows are issued.
3. Pick a format under **Download as**, and set the **File names**.
4. Choose **Issue N certificates**.

When it's done, the result shows how many certificates were issued and any rows that couldn't be drawn, with the reason. **Recipients CSV** downloads a CSV of the batch's recipients.

## Formats

- **ZIP of PDFs**: one PDF per person, in a ZIP file. This is the default.
- **One combined PDF**: every certificate in one PDF. Over 500 certificates, the PDF is split into parts in a ZIP.
- **PNG images**: one image per person, in a ZIP. Pick the **Image size**: **Screen**, **Sharp (2×)** or **Print (300 dpi)**.

## File names

Set how each file is named. The default is `{name} - {project}`. You can use `{name}`, `{row}`, `{date}`, `{project}` or any field, like `{course}`. The page shows an example. Anything in braces that isn't a field stays as typed.

## Test export

**Test export** draws the first 3 rows so you can check the result before the real batch. Test files are named "Test export - …". On verifiable certificates they carry a sample record that the verify page shows as **This is a sample, not a real certificate**. Test exports are not counted.

The **Test export** button at the top of a project does the same: it opens the **Issue** step with the most recent design and list, and starts the test export there. It is off until the project has a design and a recipient list.

In a team, editors can run a test export but only owners and admins issue.

## Plain or verifiable

The page says which kind the batch will be:

- **Plain**: "These are plain certificates without a verify link", with the reason, such as **Sign in to issue verifiable certificates** or a personal project that needs copying to a team.
- **Verifiable**: "Signed by" the device key, for the team. You can set an end date, choose to show the certificate image on the verify page, and hide names in the QR code.

See [Verifiable certificates](/guide/verifiable).

## Big batches

The web app is best up to about 2,000 rows a batch.

- In Chrome and Edge, CertiNova asks where to save and writes the file straight to disk as it goes.
- Other browsers build the file in memory. Over 2,000 rows, the page warns that the browser can run out of memory, and suggests Chrome, Edge or the desktop app.
- The [desktop app](/download), when it's out, has no batch limit and saves straight to a folder.

## Pause, resume, cancel

While a batch draws, the progress shows the time left. **Pause** stops drawing until you choose **Resume**. **Cancel** stops the batch: nothing is issued or counted. If you try to leave the page mid-batch, CertiNova asks first.

## Download again

Every batch is listed under **Issued batches**, with its design, kind, number of certificates and status. Choose **Download again** to draw the batch again from its saved rows and photos, in any format. Verifiable certificates come out with the same signatures and verify links.

**Certificates** lists each certificate in a batch with its short ID, and lets you revoke verifiable ones. See [Revoking](/guide/verifiable#revoke-certificates).

If your personal workspace removes recipients after a while (see [Your data](/guide/your-data#remove-recipients-after-a-while)), old batches lose their rows and can no longer be downloaded again.

## Counting

Each real export sends one anonymous count with the number of certificates and the format, and so does each **Download again**. Test exports and cancelled batches don't count. See [What CertiNova counts](/privacy/usage).
