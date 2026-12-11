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
  if (segments?.length === 1 && segments[0] === 'forgot') redirect('/staff/recovery')
  return RootPage({ config, params, searchParams, importMap })
}
