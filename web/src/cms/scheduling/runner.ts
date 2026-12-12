import { getPayload } from 'payload'
import { runDuePublicationSchedules } from './service'

const intervalMs = 5_000
const runnerKey = Symbol.for('school.publication-schedule-runner')
const runtime = globalThis as typeof globalThis & { [runnerKey]?: boolean }

export function startPublicationScheduleRunner() {
  if (runtime[runnerKey]) return
  runtime[runnerKey] = true

  async function sweep() {
    try {
      const { default: config } = await import('../../payload.config')
      await runDuePublicationSchedules(await getPayload({ config }))
    } catch (error) {
      // A failed transaction leaves the schedule due for the next pass.
      console.error('School publication scheduling sweep failed', error instanceof Error ? error.message : error)
    } finally {
      setTimeout(sweep, intervalMs).unref()
    }
  }

  setTimeout(sweep, 0).unref()
}
