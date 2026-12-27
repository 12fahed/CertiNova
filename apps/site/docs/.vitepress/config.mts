import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'en-US',
  title: 'CertiNova',
  description: 'Free, local-first bulk certificate generator and verifier.',
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Privacy', link: '/privacy/usage' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [{ text: 'Getting started', link: '/guide/getting-started' }],
      },
      {
        text: 'Privacy',
        items: [{ text: 'What CertiNova counts', link: '/privacy/usage' }],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/12fahed/CertiNova' }],
  },
})
