<script setup lang="ts">
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()

const steps = [
  {
    title: 'Bring your design',
    text: 'Start from a blank page or a starter design, or upload your own background as PNG, JPEG, WebP or PDF.',
  },
  {
    title: 'Place the fields',
    text: 'Add text, fields, photos, dates and QR codes. Long names shrink or wrap to fit their box.',
  },
  {
    title: 'Add recipients',
    text: 'Import CSV or Excel, paste rows or read a public Google Sheet. Columns match the fields by name.',
  },
  {
    title: 'Generate and download',
    text: 'Get a ZIP of PDFs, one combined PDF or PNG images. Teams can sign each certificate so anyone can check it.',
  },
]

const web = [
  'Personal workspace on this device, no account',
  'Sign in for team workspaces and verifiable certificates',
  'Best for batches up to about 2,000 rows',
]

const desktopPoints = [
  'No limit on batch size',
  'Saves straight to a folder',
  'Works offline, no account',
  'Plain certificates only, without a verify QR',
]
</script>

<template>
  <main id="main" class="landing">
    <section class="hero wrap" aria-labelledby="hero-title">
      <div class="hero-copy">
        <span class="pill">Free and open source</span>
        <h1 id="hero-title">Bulk certificates that stay private and prove themselves.</h1>
        <p class="lead">
          Design once, fill it from a spreadsheet and make hundreds of certificates right in your
          browser. Your personal workspace stays on your device. Sign in to work with a team and
          issue certificates anyone can verify.
        </p>
        <div class="actions">
          <a class="cn-button cn-button--primary cn-button--lg" :href="theme.urls.app">
            Open the app
          </a>
          <a class="cn-button cn-button--outline cn-button--lg" href="/download">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Desktop app
          </a>
        </div>
        <p class="note">
          No account needed for plain certificates. The desktop app for Windows and Linux comes
          after the web launch.
        </p>
      </div>

      <div class="hero-art" aria-hidden="true">
        <div class="card">
          <div class="certificate">
            <div class="kicker">Certificate of completion</div>
            <div class="name">Ananya Rao</div>
            <div class="rule" />
            <div class="course">for completing Applied Machine Learning</div>
            <div class="qr" />
            <div class="short-id">7KQ2-M9XD</div>
          </div>
        </div>
        <div class="chip">
          <span class="chip-icon">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          <span class="chip-text">
            <strong>Signature valid</strong>
            <span>Issued by Riverside Institute</span>
          </span>
        </div>
      </div>
    </section>

    <section class="band" aria-labelledby="steps-title">
      <div class="wrap stack">
        <div class="intro">
          <h2 id="steps-title">Four steps, one screen at a time</h2>
          <p>Each step saves as you go. Come back tomorrow and it is all still there.</p>
        </div>
        <ol class="steps">
          <li v-for="(step, index) in steps" :key="step.title">
            <span class="step-number" aria-hidden="true">{{ index + 1 }}</span>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <section class="wrap features" aria-label="Why CertiNova">
      <div>
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </svg>
        <h3>Made on your device</h3>
        <p>
          Certificates are drawn in your browser or the desktop app. We never receive or store the
          finished files.
        </p>
      </div>
      <div>
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path
            d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
          />
          <path d="m9 12 2 2 4-4" />
        </svg>
        <h3>Signed, so anyone can check</h3>
        <p>
          A verifiable certificate’s QR code carries its details and the issuer’s digital signature.
          Change one letter and the check fails. The signing key stays in the issuer’s browser.
        </p>
      </div>
      <div>
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <h3>Work as a team when you want</h3>
        <p>
          Sign in to share a team workspace online. Owners and admins issue, editors prepare designs
          and lists, and viewers look.
        </p>
      </div>
    </section>

    <section class="wrap compare" aria-label="Web app and desktop app">
      <div class="panel">
        <div class="panel-head">
          <h3>In the browser</h3>
          <span>Open and start</span>
        </div>
        <ul>
          <li v-for="point in web" :key="point">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {{ point }}
          </li>
        </ul>
        <a class="cn-button cn-button--primary" :href="theme.urls.app">Open the app</a>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h3>Desktop app</h3>
          <span>Windows and Linux, after the web launch</span>
        </div>
        <ul>
          <li v-for="point in desktopPoints" :key="point">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {{ point }}
          </li>
        </ul>
        <a class="cn-button cn-button--outline" href="/download">About the desktop app</a>
      </div>
    </section>

    <section class="wrap" aria-labelledby="verify-title">
      <div class="verify-band">
        <div>
          <h2 id="verify-title">Got a certificate to check?</h2>
          <p>
            Scan its QR code, upload the PDF or image, or paste its link. The check runs in your
            browser.
          </p>
        </div>
        <a class="cn-button cn-button--outline cn-button--lg" :href="theme.urls.verify">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path
              d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"
            />
          </svg>
          Verify a certificate
        </a>
      </div>
    </section>
  </main>
</template>

<style scoped>
@font-face {
  font-family: 'CertiNova Pinyon Script';
  font-display: swap;
  src: url('../../../../../../packages/fonts/files/pinyon-script/pinyon-script-regular.ttf')
    format('truetype');
}

.landing {
  color: var(--foreground);
}

.wrap {
  max-width: var(--cn-content-width);
  margin: 0 auto;
  padding-right: 24px;
  padding-left: 24px;
}

h1,
h2,
h3 {
  font-family: var(--cn-font-serif);
}

p {
  text-wrap: pretty;
}

.hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 56px;
  padding-top: 72px;
  padding-bottom: 72px;
}

.hero-copy {
  display: flex;
  flex: 1 1 460px;
  flex-direction: column;
  gap: 24px;
}

.pill {
  align-self: flex-start;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 13px;
  font-weight: 600;
}

h1 {
  font-size: clamp(38px, 5vw, 60px);
  font-weight: 400;
  line-height: 1.08;
  text-wrap: balance;
}

.lead {
  max-width: 540px;
  color: var(--muted-text);
  font-size: 18px;
  line-height: 1.55;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.note {
  color: var(--muted-text);
  font-size: 14px;
  line-height: 1.5;
}

.hero-art {
  position: relative;
  flex: 1 1 420px;
  padding: 24px 0 40px;
}

.card {
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: 0 24px 48px -24px rgba(20, 20, 19, 0.25);
}

/* The certificate is paper in both themes. */
.certificate {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  aspect-ratio: 1.414;
  border: 2px solid #c9b79c;
  border-radius: 4px;
  outline: 6px solid #fdfbf6;
  outline-offset: -10px;
  background: #fdfbf6;
  color: #141413;
}

.kicker {
  color: #8a6a3e;
  font-family: var(--cn-font-serif);
  font-size: 12px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.name {
  font-family: 'CertiNova Pinyon Script', var(--cn-font-serif);
  font-size: clamp(32px, 4vw, 46px);
  line-height: 1.2;
}

.rule {
  width: 46%;
  height: 1px;
  background: #c9b79c;
}

.course {
  padding: 0 12px;
  color: #3d3d3a;
  font-family: var(--cn-font-serif);
  font-size: 14px;
  text-align: center;
}

.qr {
  position: absolute;
  bottom: 9%;
  left: 7%;
  width: 54px;
  height: 54px;
  border: 3px solid #ffffff;
  outline: 1px solid #dedcd1;
  background: repeating-conic-gradient(#141413 0 25%, #ffffff 0 50%) 0 0 / 9px 9px;
}

.short-id {
  position: absolute;
  right: 7%;
  bottom: 10%;
  color: #5e5d59;
  font-family: var(--cn-font-mono);
  font-size: 10px;
}

.chip {
  position: absolute;
  right: -8px;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: 0 12px 28px -14px rgba(20, 20, 19, 0.3);
}

.chip-icon {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 999px;
  background: var(--good-soft);
  color: var(--good);
}

.chip-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  color: var(--muted-text);
}

.chip-text strong {
  color: var(--foreground);
  font-size: 14px;
  font-weight: 600;
}

.band {
  border-block: 1px solid var(--hairline);
  background: var(--surface);
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 40px;
  padding-top: 80px;
  padding-bottom: 80px;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 620px;
}

.intro h2,
.verify-band h2 {
  font-size: clamp(30px, 4vw, 38px);
  font-weight: 400;
  line-height: 1.15;
}

.intro p {
  color: var(--muted-text);
  font-size: 17px;
  line-height: 1.55;
}

.steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: 16px;
}

.steps li {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  border: 1px solid var(--hairline);
  border-radius: 14px;
  background: var(--background);
}

.step-number {
  color: var(--action);
  font-family: var(--cn-font-serif);
  font-size: 30px;
  line-height: 1;
}

.steps h3 {
  font-family: var(--cn-font-sans);
  font-size: 17px;
  font-weight: 600;
}

.steps p,
.features p {
  color: var(--muted-text);
  font-size: 15px;
  line-height: 1.5;
}

.features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  gap: 40px;
  padding-top: 80px;
  padding-bottom: 80px;
}

.features > div {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.features svg {
  color: var(--action);
}

.features h3 {
  font-size: 24px;
  font-weight: 500;
}

.features p {
  font-size: 16px;
}

.compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr));
  gap: 16px;
  padding-bottom: 80px;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 32px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}

.panel .cn-button {
  align-self: flex-start;
  margin-top: auto;
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.panel-head h3 {
  font-size: 26px;
  font-weight: 500;
}

.panel-head span {
  color: var(--muted-text);
  font-size: 13px;
}

.panel ul {
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--ink-soft);
  font-size: 15px;
}

.panel li {
  display: flex;
  gap: 10px;
}

.panel li svg {
  flex: none;
  color: var(--good);
}

.verify-band {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 80px;
  padding: 40px;
  border-radius: 20px;
  background: var(--sand);
}

.verify-band > div {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 560px;
}

.verify-band p {
  color: var(--muted-text);
  font-size: 16px;
  line-height: 1.5;
}

@media (max-width: 640px) {
  .hero {
    gap: 32px;
    padding-top: 40px;
    padding-bottom: 48px;
  }

  .stack,
  .features {
    padding-top: 56px;
    padding-bottom: 56px;
  }

  .verify-band,
  .panel {
    padding: 24px;
  }

  .chip {
    right: 0;
  }
}

@media (max-width: 480px) {
  .certificate {
    justify-content: flex-start;
    gap: 6px;
    padding-top: 9%;
  }

  .kicker {
    font-size: 9px;
  }

  .course {
    font-size: 11px;
  }

  .qr {
    width: 34px;
    height: 34px;
    border-width: 2px;
    background-size: 6px 6px;
  }
}
</style>
