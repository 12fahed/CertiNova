import type { VerifiableBlock } from './gate.ts'

export type BlockAction = { kind: 'setup'; label: string } | { kind: 'copy-to-team'; label: string }

export interface BlockCopy {
  readonly text: string
  readonly action?: BlockAction
}

const setup = (label: string): BlockAction => ({ kind: 'setup', label })

/** What the Issue screen says when certificates will be plain, and the next step. */
export const BLOCK_COPY: Readonly<Record<VerifiableBlock, BlockCopy>> = {
  desktop: {
    text: 'Certificates made in the desktop app can’t be verified. To issue verifiable certificates, use the CertiNova web app.',
  },
  'no-accounts': { text: '' },
  'no-directory': {
    text: 'Verifiable certificates are not set up in this copy of CertiNova (no directory).',
  },
  'signed-out': { text: 'Sign in to issue verifiable certificates.' },
  personal: {
    text: 'This project is saved on this device. Verifiable certificates are issued by a team.',
    action: { kind: 'copy-to-team', label: 'Copy to team' },
  },
  role: { text: 'Only owners and admins issue verifiable certificates in a team.' },
  offline: { text: 'You’re offline. Verifiable certificates need the connection.' },
  unsupported: {
    text: 'This browser can’t keep a signing key. Use a current Chrome, Edge, Firefox or Safari to issue verifiable certificates.',
  },
  loading: { text: 'Checking this device’s signing key…' },
  unknown: {
    text: 'Can’t reach the CertiNova directory to check this device’s signing key.',
    action: setup('Open signing'),
  },
  'no-key': {
    text: 'Set up signing on this device to issue verifiable certificates.',
    action: setup('Set up signing'),
  },
  unregistered: {
    text: 'This device’s signing key is not registered yet.',
    action: setup('Finish setting up'),
  },
  retired: {
    text: 'This device’s signing key was retired.',
    action: setup('Set up a new key'),
  },
  compromised: {
    text: 'This device’s signing key was marked compromised.',
    action: setup('Set up a new key'),
  },
}
