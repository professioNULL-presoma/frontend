// @vitest-environment node
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it } from 'vitest'

// 크롬 140 미만·오래된 웹뷰처럼 Uint8Array.prototype.toHex가 없는 환경을 만든다.
const proto = Uint8Array.prototype as { toHex?: unknown }
const original = Object.getOwnPropertyDescriptor(proto, 'toHex')
afterEach(() => {
  if (original) Object.defineProperty(proto, 'toHex', original)
  else delete proto.toHex
})

async function samplePdf() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  doc.addPage().drawText('SAMPLE REGISTRY', { x: 50, y: 700, size: 12, font })
  return doc.save()
}

describe('pdf.js legacy 빌드', () => {
  it('toHex가 없는 브라우저에서도 PDF를 열고 글자를 읽는다', async () => {
    delete proto.toHex
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = getDocument({ data: await samplePdf(), verbosity: 0, stopAtErrors: true })
    const pdf = await task.promise
    const page = await pdf.getPage(1)
    const text = await page.getTextContent()
    expect(text.items.map((i) => ('str' in i ? i.str : '')).join('')).toContain('SAMPLE REGISTRY')
    await task.destroy()
  })
})
