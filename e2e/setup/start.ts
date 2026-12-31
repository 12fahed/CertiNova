// Keeps the E2E servers up for debugging (`pnpm e2e:serve`): the same setup as a run, until Ctrl+C.
// Runs started meanwhile reuse these servers.
import globalSetup from './global-setup.ts'
import { URLS } from './env.ts'

const teardown = await globalSetup()
console.log(`web ${URLS.web}\nverify ${URLS.verify}\ndirectory ${URLS.directory}\nCtrl+C to stop.`)
const stop = () => {
  teardown().then(
    () => process.exit(0),
    (error: unknown) => {
      console.error(error)
      process.exit(1)
    },
  )
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
