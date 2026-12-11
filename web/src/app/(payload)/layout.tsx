import '@payloadcms/next/css'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import { notFound } from 'next/navigation'
import type { ServerFunctionClient } from 'payload'
import type { ReactNode } from 'react'
import { SchoolDocument } from '../document'
import { importMap } from './admin/importMap'
import { canServeSchoolCms } from './school-schema'

const serverFunction: ServerFunctionClient = async (args) => {
  'use server'
  if (!canServeSchoolCms()) notFound()

  const { default: config } = await import('@payload-config')
  return handleServerFunctions({ ...args, config, importMap })
}

export default async function Layout({ children }: { children: ReactNode }) {
  if (!canServeSchoolCms()) return <SchoolDocument>{children}</SchoolDocument>

  const { default: config } = await import('@payload-config')
  return (
    <RootLayout config={config} importMap={importMap} serverFunction={serverFunction}>
      {children}
    </RootLayout>
  )
}
