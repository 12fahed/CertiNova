/**
 * The desktop app's release state. It ships after the web launch (ADR 018). When the first
 * desktop release is on GitHub, set `released` to true: the download page then shows the
 * download button and drops the "when it's released" labels from the install notes.
 */
export const desktop = {
  released: false,
  platforms: ['Windows', 'Linux'],
} as const
