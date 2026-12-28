import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme-without-fonts'
import ChangelogList from './components/ChangelogList.vue'
import DesktopStatus from './components/DesktopStatus.vue'
import LandingPage from './components/LandingPage.vue'
import ReleaseTag from './components/ReleaseTag.vue'
import SiteLayout from './SiteLayout.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  Layout: SiteLayout,
  enhanceApp({ app }) {
    app.component('LandingPage', LandingPage)
    app.component('DesktopStatus', DesktopStatus)
    app.component('ReleaseTag', ReleaseTag)
    app.component('ChangelogList', ChangelogList)
  },
} satisfies Theme
