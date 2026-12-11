import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { hash, readPages } from './archive-model.mjs'

export function verifyIntake(raw, receipt) {
  assert.equal(hash(raw), receipt.projectionSha256, 'Projection and receipt are from different runs')
  assert.match(receipt.inventorySha256 ?? '', /^[a-f0-9]{64}$/u, 'Missing source inventory fingerprint')
  assert.ok(Number.isSafeInteger(receipt.sourceImageReferences) && receipt.sourceImageReferences >= 0)
  assert.equal(receipt.sourceImageReferences, receipt.verifiedImageReferences, 'Unverified photo references')
  for (const missing of [receipt.missingImageReferences, receipt.missingImagePlacements]) {
    assert.ok(Array.isArray(missing) && missing.length === 0, 'The projection still contains unresolved photos')
  }
  const pages = readPages(JSON.parse(raw))
  assert.equal(pages.length, receipt.counts?.pages, 'The receipt has a different page count')
  return { pages, inventorySha256: receipt.inventorySha256 }
}

export async function readIntake(projectionFile, receiptFile) {
  const [raw, receipt] = await Promise.all([readFile(projectionFile), readFile(receiptFile, 'utf8')])
  return verifyIntake(raw, JSON.parse(receipt))
}
