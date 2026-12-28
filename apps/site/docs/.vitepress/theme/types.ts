import type { DefaultTheme } from 'vitepress/theme-without-fonts'
import type { SiteUrls } from '../../../lib/urls.ts'

export interface ThemeConfig extends DefaultTheme.Config {
  urls: SiteUrls
}
