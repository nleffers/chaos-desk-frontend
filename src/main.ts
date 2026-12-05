// The app's stylesheet (frontend#45), first, as create-vue places it.
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { ConfigError, loadConfig } from './config'
import { installPreloadErrorReload } from './preloadErrorReload'

installPreloadErrorReload()

// Nothing mounts until config.json has loaded and passed validation (record 0001).
async function start(): Promise<void> {
  try {
    await loadConfig()
  } catch (error) {
    showStartupError(error)
    return
  }

  const app = createApp(App)

  app.use(createPinia())
  app.use(router)

  app.mount('#app')
}

// Plain text in #app, details in the console. No retry, no partial app.
function showStartupError(error: unknown): void {
  console.error(error)
  const message = error instanceof ConfigError ? error.message : 'config.json could not be loaded'
  const root = document.getElementById('app')
  if (root) {
    root.textContent = message
  }
}

void start()
