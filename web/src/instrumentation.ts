import { isCmsConfigured } from './cms-settings'
import { isPublicationSchedulingEnabled } from './cms/scheduling/settings'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.VERCEL !== '1' &&
      isPublicationSchedulingEnabled() && isCmsConfigured()) {
    const { startPublicationScheduleRunner } = await import('./cms/scheduling/runner')
    startPublicationScheduleRunner()
  }
}
