import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

// Two silent seconds of generated colour bars. No user media is accepted.
const digest = '520ec5b9b5a150705eac2b57759aa55162c3a7efd1886f1d53ebd7856bbbd7d8'
export const proofChunk = 1024
export async function proofFixture() {
  const data = await readFile(path.join(process.cwd(), 'src/cms/pilot-test-pattern.mp4'))
  if (data.length > 65536 || createHash('sha256').update(data).digest('hex') !== digest) {
    throw new Error('Practice clip unavailable.')
  }
  return data
}
export function validChunk(fixture:Buffer, offset:number, part:Buffer) {
  return Number.isSafeInteger(offset) && offset >= 0 && offset < fixture.length && offset % proofChunk === 0 &&
    part.equals(fixture.subarray(offset, offset + proofChunk))
}
