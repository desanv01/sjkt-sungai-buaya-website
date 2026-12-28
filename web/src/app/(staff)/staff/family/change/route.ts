import { familyAPI } from '@/cms/family'

export const dynamic = 'force-dynamic'
export function GET(request: Request) { return familyAPI(request) }
export function POST(request: Request) { return familyAPI(request) }
