import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { staffScope } from '@/cms/access'
import { isStaffGoogleEnabled } from '@/cms/google-auth-config'
import { generatePageMetadata, RootPage } from '@payloadcms/next/views'
import { notFound, redirect } from 'next/navigation'
import { canRegisterFirstUserLocally } from '@/cms-settings'
import { canServeSchoolCms } from '../../school-schema'
import { importMap } from '../importMap'

export const dynamic = 'force-dynamic'

type AdminPageProps = {
  params: Promise<{ segments: string[] }>
  searchParams: Promise<Record<string, string | string[]>>
}

export async function generateMetadata({ params, searchParams }: AdminPageProps) {
  if (!canServeSchoolCms()) return {}
  const { default: config } = await import('@payload-config')
  return generatePageMetadata({ config, params, searchParams })
}

export default async function AdminPage({ params, searchParams }: AdminPageProps) {
  if (!canServeSchoolCms()) notFound()

  const { segments } = await params
  if (segments?.[0]?.toLowerCase() === 'create-first-user' && !canRegisterFirstUserLocally()) {
    notFound()
  }

  const { default: config } = await import('@payload-config')
  if (segments?.[0] === 'login') redirect('/staff/sign-in')
  if (isStaffGoogleEnabled() && segments?.[0] === 'create-first-user') notFound()
  if (!isStaffGoogleEnabled() && segments?.[0] === 'forgot') redirect('/staff/recovery')
  if (segments?.[0] !== 'create-first-user') {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: await headers() })
    const staff = staffScope(user)
    if (!staff) redirect('/staff/sign-in')
    if (staff.role !== 'owner') notFound()
  }
  return RootPage({ config, params, searchParams, importMap })
}
