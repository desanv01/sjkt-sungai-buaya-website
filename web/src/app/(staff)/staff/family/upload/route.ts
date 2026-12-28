import { familyAPI } from '@/cms/family'

export function GET(request: Request) { return familyAPI(request, true) }
export function POST(request: Request) { return familyAPI(request, true) }
