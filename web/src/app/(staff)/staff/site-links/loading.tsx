'use client'

import { toolName } from '@/domain/family-route'
import { useStaffText } from '@/components/staff/StaffHeader'

export default function LoadingMenus() {
  const {ui,t}=useStaffText()
  return <main lang={ui} style={{padding:'2rem'}}>
    <h1>{toolName(ui,'navigation')}</h1>
    <p role="status">{t('Menyemak akses dan memuatkan pautan…','Checking access and loading links…','அணுகலைச் சரிபார்த்து இணைப்புகளை ஏற்றுகிறது…')}</p>
  </main>
}
