import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import { createApp } from 'vue'
import App from './App.vue'
import { followSystemColorScheme } from './lib/color-scheme.ts'
import './styles/main.css'

followSystemColorScheme()
createApp(App).mount('#app')
