---
title: Download the desktop app
description: The CertiNova desktop app for Windows and Linux makes plain certificates offline, with no batch limit. It arrives after the web launch.
sidebar: false
aside: false
prev: false
next: false
editLink: false
---

# Download the desktop app

The desktop app is CertiNova on your own computer, for Windows and Linux. It makes plain certificates without the internet and saves them straight to a folder.

<DesktopStatus />

## What it does

- **No limit on batch size.** The web app is best up to about 2,000 rows a batch. The desktop app handles any size.
- **Saves straight to a folder.** No browser downloads to sort out afterwards.
- **Works offline, with no account.** Your projects, designs and lists stay on your computer.
- **Uses your installed fonts** as well as the fonts you upload.

## What it doesn't do

The desktop app makes **plain certificates only**. It has no sign-in, no team workspaces and no verification QR, so its certificates can't be checked on the verify page. A design can still hold a plain QR code with your own text or link.

For certificates anyone can verify, use the [web app](app:/) and a [team workspace](/guide/verifiable). The reasons are in [ADR 018](github:/blob/main/docs/adr/018-desktop-generates-plain-certificates.md).

Like the web app, the desktop app counts generated certificates and app opens anonymously. See [What CertiNova counts](/privacy/usage).

## System requirements <ReleaseTag />

- **Windows:** Windows 10 or 11, 64-bit.
- **Linux:** a 64-bit distribution with WebKitGTK 4.1, such as Ubuntu 22.04 or newer, Debian 12 or newer, or Fedora 39 or newer.
- About 200 MB of free disk space, plus room for your projects and the certificates you save.
- 4 GB of memory or more. Very large batches with photos need more.

## Install on Windows <ReleaseTag />

1. Open [GitHub Releases](releases:) and download the Windows installer (`.exe`) of the latest release.
2. Run the installer and follow the steps.
3. Open CertiNova from the Start menu.

**If Windows says "Windows protected your PC".** Microsoft Defender SmartScreen shows this for programs it hasn't seen often, which is common for new releases. Check that the file came from the CertiNova GitHub Releases page, then choose **More info** and **Run anyway**. If the file came from anywhere else, don't run it.

## Install on Linux <ReleaseTag />

Download one of these from [GitHub Releases](releases:):

- **AppImage**, for most distributions. Make it executable, then run it:

  ```bash
  chmod +x CertiNova_*.AppImage
  ./CertiNova_*.AppImage
  ```

- **.deb**, for Debian, Ubuntu and their relatives:

  ```bash
  sudo apt install ./certinova_*.deb
  ```

## Updates <ReleaseTag />

New versions are listed in the [changelog](/changelog) and on GitHub Releases. To update, download the new version and install it over the old one: run the new Windows installer, install the new `.deb`, or replace the old AppImage file. Your projects stay where they are.

## Uninstall <ReleaseTag />

- **Windows:** open **Settings**, then **Apps**, then **Installed apps**, find CertiNova and choose **Uninstall**.
- **Linux .deb:** run `sudo apt remove certinova`.
- **Linux AppImage:** delete the AppImage file.

Uninstalling removes the app. The certificates you saved stay in your folders.
