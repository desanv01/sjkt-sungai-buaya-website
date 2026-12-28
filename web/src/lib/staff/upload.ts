import { staffFetch } from './session'

const retryMessage = 'Muat naik gagal. Fail masih dipilih. Cuba lagi.'
const maxBytes = 10 * 1024 * 1024

async function readResponse(response: Response) {
  const data = await response.json().catch(() => undefined)
  if (!response.ok || !data) {
    throw new Error(typeof data?.message === 'string' ? data.message : retryMessage)
  }
  return data
}

function postJson(path: string, data: object, signal?:AbortSignal) {
  return staffFetch(path, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(readResponse)
}

export async function uploadStaffFile({ record, alt, file, kind, signal }: {
  signal?:AbortSignal
  record: number | string
  alt: string
  file: File
  kind: 'photo' | 'document'
}): Promise<{ id: number; alt: string }> {
  if (!file.size || file.size > maxBytes) throw new Error('Pilih fail yang tidak melebihi 10 MB.')
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const checksum = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const upload = await postJson('/staff/author/upload/prepare', { record, alt, kind, bytes: file.size, checksum }, signal)
  let result
  if (upload.mode === 'multipart') {
    const body = new FormData()
    body.set('record', String(record))
    body.set('alt', alt)
    body.set(kind, file)
    result = await staffFetch('/staff/author/upload', { method: 'POST', body, signal }).then(readResponse)
  } else {
    const response = await fetch(upload.url, {
      method: 'PUT', signal,
      headers: upload.headers,
      credentials: 'omit',
      body: file,
    })
    if (!response.ok) throw new Error(retryMessage)
    result = await postJson('/staff/author/upload/finalize', { id: upload.id }, signal)
  }
  if (!Number.isSafeInteger(result?.id) || typeof result?.alt !== 'string') throw new Error(retryMessage)
  return { id: result.id, alt: result.alt }
}
