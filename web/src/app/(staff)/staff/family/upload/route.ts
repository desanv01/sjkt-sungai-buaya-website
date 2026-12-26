import { familyAPI } from '@/cms/family'

export function POST(request: Request) { return familyAPI(request, true) }
