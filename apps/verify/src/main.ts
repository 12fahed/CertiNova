import { readRecordFragment } from './fragment.ts'
import './style.css'

function render(root: HTMLElement, record: string | null): void {
  const heading = document.createElement('h1')
  heading.textContent = 'Verify a certificate'

  const status = document.createElement('p')
  status.textContent = record
    ? 'Verification is not available yet.'
    : 'Scan the QR code on a CertiNova certificate to verify it.'

  root.replaceChildren(heading, status)
}

const root = document.querySelector<HTMLElement>('#app')
if (root) render(root, readRecordFragment(window.location.hash))
