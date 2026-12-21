import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import fontUrl from '@expo-google-fonts/nanum-gothic/400Regular/NanumGothic_400Regular.ttf?url'
import { registryPreview } from './registry'

GlobalWorkerOptions.workerSrc = worker

export function loadPdf(data: Uint8Array) {
  const assets = new URL(import.meta.env.BASE_URL + 'pdf/', location.origin).href
  return getDocument({
    data,
    verbosity: 0,
    stopAtErrors: true,
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    iccUrl: assets + 'iccs/',
    wasmUrl: assets + 'wasm/',
    useWorkerFetch: true,
    canvasMaxAreaInBytes: 24_000_000,
  })
}

export async function readRegistry(file: File) {
  const task = loadPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    const pdf = await task.promise
    if (pdf.numPages < 1 || pdf.numPages > 20) throw new Error()
    const pages: string[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      // 스캔 이미지만 있는 행은 텍스트 추출에서 사라지므로 혼합 PDF도 보류한다.
      const ops = await page.getOperatorList()
      if (
        ops.fnArray.some((op: number) =>
          [
            OPS.paintImageXObject,
            OPS.paintInlineImageXObject,
            OPS.paintImageMaskXObject,
            OPS.paintImageXObjectRepeat,
            OPS.paintInlineImageXObjectGroup,
            OPS.paintImageMaskXObjectGroup,
            OPS.paintImageMaskXObjectRepeat,
          ].some((type) => type === op),
        )
      )
        throw new Error()
      const content = await page.getTextContent()
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
          .join(''),
      )
      page.cleanup()
    }
    return registryPreview(pages)
  } finally {
    await task.destroy()
  }
}

// 원본의 이미지, 첨부파일, 숨은 글자와 속성을 복사하지 않는다.
export async function writeRegistry(pages: string[][]) {
  const [{ PDFDocument }, { default: fontkit }, res] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
    fetch(fontUrl),
  ])
  if (!res.ok) throw new Error()
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await res.arrayBuffer(), { subset: true })
  const alphabet = new Set(font.getCharacterSet())
  for (const lines of pages) {
    const page = doc.addPage([620, Math.max(842, lines.length * 18 + 80)])
    let y = page.getHeight() - 48
    for (const line of lines) {
      let x = 32
      for (const word of line.split(' ')) {
        if (Array.from(word).some((c) => !alphabet.has(c.codePointAt(0)!))) throw new Error()
        page.drawText(word, { font, size: 11, x, y })
        x += font.widthOfTextAtSize(word, 11) + 6
      }
      if (x > 600) throw new Error()
      y -= 18
    }
  }
  return new File([new Uint8Array(await doc.save())], 'masked-registry.pdf', {
    type: 'application/pdf',
  })
}
