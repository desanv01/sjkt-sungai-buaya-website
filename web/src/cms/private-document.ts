export function privateDocumentName(value: unknown): value is string {
  return typeof value === 'string' && /^staff-document-[a-f0-9]{64}\.pdf$/u.test(value)
}

export function isPdfDocument(bytes: Buffer) {
  return /^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/u.test(bytes.subarray(0, 12).toString('latin1')) &&
    /%%EOF[\t\n\f\r ]*$/u.test(bytes.subarray(-1024).toString('latin1'))
}
