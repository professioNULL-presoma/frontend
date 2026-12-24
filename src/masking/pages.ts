import type { PageViewport, PDFPageProxy } from 'pdfjs-dist'
import { MAX_FILE_BYTES } from '../api/contracts'
import type { Box, Token } from './detect'

const MAX_PAGES = 20
const PDF_SCALE = 200 / 72 // 서버 OCR이 PDF를 읽는 해상도
const tokens = new WeakMap<HTMLCanvasElement, Token[]>()
const encoded = new WeakSet<Blob>()

export type PageSource = {
  count: number
  render: (index: number) => Promise<HTMLCanvasElement>
  close: () => void
}

// OCR을 보완하는 원본 PDF의 글자는 화면을 벗어나면 캔버스와 함께 해제된다.
export function textTokens(canvas: HTMLCanvasElement): Token[] {
  return tokens.get(canvas) ?? []
}

function scaleFor(width: number, height: number, scale: number) {
  if (!Number.isFinite(width * height) || width <= 0 || height <= 0) throw new Error()
  return Math.min(scale, 3000 / Math.max(width, height), Math.sqrt(5_000_000 / (width * height)))
}

function surface(width: number, height: number, alpha = false) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width)
  canvas.height = Math.ceil(height)
  const context = canvas.getContext('2d', { alpha })
  if (!context) throw new Error()
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return { canvas, context }
}

async function photoCanvas(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const { width, height } = bitmap
    if (width * height > 24_000_000) throw new Error()
    const scale = scaleFor(width, height, 1)
    const { canvas, context } = surface(width * scale, height * scale)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    bitmap.close()
  }
}

async function horizontalText(page: PDFPageProxy, view: PageViewport): Promise<Token[]> {
  const { items, styles } = await page.getTextContent()
  const result: Token[] = []
  const scale = view.scale * view.userUnit
  for (const item of items) {
    if (!('str' in item) || item.dir !== 'ltr' || !item.str.trim()) continue
    const [a, b, , , x, y] = item.transform
    const style = styles[item.fontName]
    // 화면에서 똑바로 읽히는 가로 글자만 보조 후보로 쓴다.
    const angle = Math.atan2(b, a) - (view.rotation * Math.PI) / 180
    if (style?.vertical || Math.cos(angle) < 0.9999) continue
    const [left, baseline] = view.convertToViewportPoint(x, y)
    const h = item.height * scale
    const x0 = Math.max(0, left / view.width)
    const x1 = Math.min(1, (left + item.width * scale) / view.width)
    const y0 = Math.max(0, (baseline - h * Math.max(1, style?.ascent ?? 1)) / view.height)
    const y1 = Math.min(1, (baseline + h * Math.max(0.25, -(style?.descent ?? 0))) / view.height)
    if (x1 > x0 && y1 > y0) {
      result.push({ text: item.str, box: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } })
    }
  }
  return result
}

async function pdfCanvas(page: PDFPageProxy) {
  try {
    const { width, height } = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: scaleFor(width, height, PDF_SCALE) })
    // Windows Chrome의 불투명 캔버스는 글자 가장자리에 색 띠를 만든다.
    // 서명·도장으로 오인하지 않도록 PDF 글자는 알파 채널이 있는 흰 바탕에 그린다.
    const { canvas } = surface(viewport.width, viewport.height, true)
    await page.render({ canvas, viewport, background: 'white' }).promise
    tokens.set(canvas, await horizontalText(page, viewport))
    return canvas
  } finally {
    page.cleanup()
  }
}

function source(count: number, render: PageSource['render'], dispose?: () => void): PageSource {
  let closed = false
  let busy = false
  return {
    count,
    async render(index) {
      if (closed || busy || !Number.isInteger(index) || index < 0 || index >= count) {
        throw new Error()
      }
      busy = true
      try {
        const canvas = await render(index)
        if (closed) {
          canvas.width = canvas.height = 0
          throw new Error()
        }
        return canvas
      } finally {
        busy = false
      }
    },
    close() {
      if (closed) return
      closed = true
      dispose?.()
    },
  }
}

export async function openPages(files: readonly File[]): Promise<PageSource> {
  if (
    !files.length ||
    files.length > MAX_PAGES ||
    files.some((file) => !file.size || file.size > MAX_FILE_BYTES)
  )
    throw new Error()
  if (files.every((file) => file.type === 'image/jpeg' || file.type === 'image/png')) {
    return source(files.length, (index) => photoCanvas(files[index]!))
  }
  const file = files[0]!
  if (files.length !== 1 || file.type !== 'application/pdf') throw new Error()
  const { loadPdf } = await import('./pdf')
  const task = loadPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    const pdf = await task.promise
    if (pdf.numPages < 1 || pdf.numPages > MAX_PAGES) throw new Error()
    return source(
      pdf.numPages,
      async (index) => pdfCanvas(await pdf.getPage(index + 1)),
      () => void task.destroy().catch(() => {}),
    )
  } catch {
    await task.destroy()
    throw new Error()
  }
}

export async function renderPreview(file: File, index: number): Promise<HTMLCanvasElement> {
  const pages = await openPages([file])
  try {
    return await pages.render(index)
  } finally {
    pages.close()
  }
}

export async function encodePage(
  canvas: HTMLCanvasElement,
  regions: readonly Box[],
  asPdf = false,
): Promise<Blob> {
  const { width, height } = canvas
  if (!width || !height) throw new Error()
  const { canvas: copy, context } = surface(width, height)
  try {
    context.drawImage(canvas, 0, 0)
    context.fillStyle = 'black'
    for (const box of regions) {
      const right = box.x + box.width
      const bottom = box.y + box.height
      if (
        ![box.x, box.y, right, bottom].every(Number.isFinite) ||
        box.x < 0 ||
        box.y < 0 ||
        box.width <= 0 ||
        box.height <= 0 ||
        right > 1 + Number.EPSILON ||
        bottom > 1 + Number.EPSILON
      )
        throw new Error()
      const x = Math.floor(box.x * width)
      const y = Math.floor(box.y * height)
      context.fillRect(x, y, Math.ceil(right * width) - x, Math.ceil(bottom * height) - y)
    }
    const type = asPdf ? 'image/jpeg' : 'image/png'
    const blob = await new Promise<Blob>((resolve, reject) =>
      copy.toBlob(
        (result) => {
          if (!result || !result.size || result.type !== type || result.size > MAX_FILE_BYTES) {
            reject(new Error())
          } else resolve(result)
        },
        type,
        0.9,
      ),
    )
    encoded.add(blob)
    return blob
  } finally {
    copy.width = copy.height = 0
  }
}

export async function buildDocument(pages: readonly Blob[], asPdf: boolean): Promise<File> {
  // 원본 사진이나 기존 PDF의 이미지·글자·속성은 가져오지 않는다.
  if (
    !pages.length ||
    pages.length > MAX_PAGES ||
    pages.some((image) => !encoded.has(image)) ||
    pages.reduce((size, image) => size + image.size, 0) > MAX_FILE_BYTES
  )
    throw new Error()
  if (!asPdf) {
    if (pages.length !== 1 || pages[0]!.type !== 'image/png') throw new Error()
    return new File([pages[0]!], 'masked-1.png', { type: 'image/png' })
  }

  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create({ updateMetadata: false })
  for (const blob of pages) {
    const data = new Uint8Array(await blob.arrayBuffer())
    const image = blob.type === 'image/jpeg' ? await doc.embedJpg(data) : await doc.embedPng(data)
    const { width, height } = image.scale(1 / PDF_SCALE)
    doc.addPage([width, height]).drawImage(image, { width, height })
  }
  const bytes = await doc.save()
  if (bytes.length > MAX_FILE_BYTES) throw new Error()
  return new File([new Uint8Array(bytes)], 'masked-document.pdf', { type: 'application/pdf' })
}
