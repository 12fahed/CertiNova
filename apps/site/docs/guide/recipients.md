---
title: Recipients
description: Import recipient lists from CSV, Excel, a paste or a Google Sheet. Match columns, fix problems and add photos before you issue.
---

# Recipients

A recipient list holds one row per certificate. Its columns fill the fields of your design. A project can have several lists.

Files are read on your device; the file itself is never uploaded. In a personal workspace the rows stay on your device. In a team workspace they're saved in the team's online workspace, so members can use them.

## Import a list

In the **Recipients** step, make a **New recipient list** and choose a source:

- **Choose a file**: a CSV or Excel (`.xlsx`) file, up to 20 MB. For a workbook with several sheets, pick the sheet. Old `.xls` files and password-protected files don't work; save them as `.xlsx` or CSV first.
- **Paste**: rows copied from a spreadsheet, or names one per line.
- **Google Sheet**: a link to a public Google Sheet. Your browser reads the sheet straight from Google. In Google Sheets, open **Share**, set **General access** to **Anyone with the link**, and copy the link.
- **Start empty**: an empty list with a column for each field of the project's designs.

Tick **The first row has column names** if it does. A list can have up to 50,000 rows and 200 columns. If a file isn't UTF-8, CertiNova reads it as Western (Windows-1252) and tells you.

Lists of more than 2,000 rows can be slow in the browser. The [desktop app](/download), when it's out, handles any size.

To update a list later, choose **Import again**, then replace the rows or add the new ones to the end.

## Match columns

CertiNova matches columns to fields by name. Under **Match columns**, check each pair and change any that look wrong. A guess is marked **Likely match · check it**. Choose **Not on design** for columns you don't need. If a field has no column, add one or map a column to it.

## Checks

The **Checks** panel looks at every row:

- **Missing values.** A row with no value for a field the design uses (or for the name field) blocks issuing.
- **Missing photos.** A row whose photo isn't found blocks issuing.
- **Possible duplicates.** Rows with the same name and the same other values. This is a warning only; you can still issue.

If the project has several designs, choose which design to check against. When all is well, the panel says **Every row is ready to issue.** You can also issue just the ready rows and fix the rest later.

## Edit rows

The list works like a small spreadsheet. Press Enter or F2 to edit a cell and Delete to clear it. Use **Add row**, **Search rows**, and the column menu to **Rename column**, **Delete column** or **Add column**. The **Problems** filter shows only rows that need fixing. Select rows to delete them or to issue just those rows.

Each issued batch keeps its own copy of the list, so later edits don't change certificates you already issued.

## Photos

If your design has a photo field, each row holds a photo file name in that column, such as `priya.jpg`. Then add the photos:

1. In the list, open **Photos** and choose **Add photos**.
2. Drop a ZIP or a folder of photos, or choose one. PNG, JPEG and WebP work. Large photos are scaled down to 1600 pixels.
3. Each photo matches the row whose photo column has its file name. Case doesn't matter, and the extension is optional: `priya` or `priya.jpg` both find `Priya.png`.

CertiNova then tells you how many rows have their photo, which rows have none, and which photos match no row. Limits: 15 MB per photo, 500 MB and 20,000 photos per import.

Recipient photos are never published to the verify page.
