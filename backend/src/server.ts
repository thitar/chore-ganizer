import 'dotenv/config'
import http from 'http'
import app from './app'
import { notifyOverdue } from './services/overdue.notification.service'
import { notifyDueSoon } from './services/due-soon.notification.service'

const PORT = Number(process.env.PORT) || 3010
const HOST = process.env.HOST || '0.0.0.0'

// Create HTTP server with the Express app
const server = http.createServer(app)

const NOTIFY_SWEEP_INTERVAL_MS = 5 * 60 * 1000
let isNotifySweepRunning = false

async function runSweepStep(name: string, step: () => Promise<void>): Promise<void> {
  try {
    await step()
  } catch (err) {
    console.warn(`[${name}] sweep failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}

async function runNotifySweep(): Promise<void> {
  if (isNotifySweepRunning) return
  isNotifySweepRunning = true
  try {
    // Independent steps: one failing doesn't stop the other.
    await runSweepStep('due-soon', () => notifyDueSoon())
    await runSweepStep('overdue', () => notifyOverdue())
  } finally {
    isNotifySweepRunning = false
  }
}

const notifySweepTimer = setInterval(() => {
  void runNotifySweep()
}, NOTIFY_SWEEP_INTERVAL_MS)

void runNotifySweep()

server.listen(PORT, HOST, () => {
  console.log(`Server running on http://${HOST}:${PORT}`)
  console.log(`Health check: http://${HOST}:${PORT}/api/health`)
})

// Node's default for both of these is to crash the process — the right
// call, since the app's state after an uncaught error is unknown. Log first
// so the crash is diagnosable, then exit; Docker's restart policy brings the
// container back up.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason)
  process.exit(1)
})

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err)
  process.exit(1)
})

// Graceful shutdown handlers
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...')
  clearInterval(notifySweepTimer)
  server.close(() => process.exit(0))
})

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down...')
  clearInterval(notifySweepTimer)
  server.close(() => process.exit(0))
})

export default server
