import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'en-US',
  title: 'CertiNova',
  description: 'Free, local-first bulk certificate generator and verifier.',
  cleanUrls: true,
  themeConfig: {
    nav: [{ text: 'Guide', link: '/guide/getting-started' }],
    sidebar: [
      {
        text: 'Guide',
        items: [{ text: 'Getting started', link: '/guide/getting-started' }],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/12fahed/CertiNova' }],
  },
})
