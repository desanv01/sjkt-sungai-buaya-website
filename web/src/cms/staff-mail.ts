import type { PayloadEmailAdapter } from 'payload'
import { StaffMailUnavailable } from './staff-recovery'

/** Keep provider exception bodies, recipient addresses and recovery links out of application logs. */
export function safeStaffMail(transport: PayloadEmailAdapter): PayloadEmailAdapter {
  return (args) => {
    const configured = transport(args)
    return {
      ...configured,
      async sendEmail(message) {
        try {
          await configured.sendEmail(message)
        } catch {
          throw new StaffMailUnavailable()
        }
      },
    }
  }
}

export const unavailableStaffMail: PayloadEmailAdapter = () => ({
  name: 'school-staff-mail-unconfigured',
  defaultFromAddress: 'unconfigured@school-preview.invalid',
  defaultFromName: 'School staff accounts',
  async sendEmail() {
    throw new StaffMailUnavailable()
  },
})
