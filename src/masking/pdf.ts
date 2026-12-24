// legacy 빌드를 쓴다. 기본 빌드는 Uint8Array.prototype.toHex(크롬 140+)를 그대로 호출해서
// 크롬 140 미만·업데이트가 안 된 웹뷰에서는 PDF를 열자마자 실패한다. 워커는 따로 도는
// 전역이라 앱 쪽 폴리필로는 막을 수 없고, legacy 빌드는 본체·워커 모두 폴리필을 담고 있다.
import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { PDFOperatorList } from 'pdfjs-dist/types/src/display/api'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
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

// PDF 이미지는 단위 정사각형에 그려진다. 화소 수가 아닌 변환 행렬의 행렬식이 지면 면적이다.
function areaScale(matrix: ArrayLike<number>) {
  return Math.abs(matrix[0]! * matrix[3]! - matrix[1]! * matrix[2]!)
}

/**
 * 그려진 이미지 면적 합이 쪽 면적의 이 비율을 넘으면 스캔본으로 보고 막는다.
 * 인터넷등기소 등기부 첫 쪽의 QR(약 38pt)·띠(약 140×17pt)는 1%도 되지 않아 통과하고,
 * 쪽 전체가 이미지인 스캔본은 걸러진다.
 */
export const SCAN_AREA_RATIO = 0.3

export function isScannedPage(view: number[], ops: Pick<PDFOperatorList, 'fnArray' | 'argsArray'>) {
  const pageArea = (view[2]! - view[0]!) * (view[3]! - view[1]!)
  if (!Number.isFinite(pageArea) || pageArea <= 0) return true
  const stack: number[] = []
  let scale = 1
  let area = 0
  // 여러 조각으로 나뉜 스캔도 놓치지 않도록 겹친 영역까지 보수적으로 합산한다.
  for (const [i, op] of ops.fnArray.entries()) {
    const args = ops.argsArray[i]
    switch (op) {
      case OPS.save:
      case OPS.beginGroup:
        stack.push(scale)
        break
      case OPS.paintFormXObjectBegin:
        stack.push(scale)
        if (args[0]) scale *= areaScale(args[0])
        break
      case OPS.beginAnnotation:
        stack.push(scale)
        scale = areaScale(args[2]) * areaScale(args[3])
        break
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
      case OPS.endAnnotation:
        scale = stack.pop() ?? 1
        break
      case OPS.transform:
        scale *= areaScale(args)
        break
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        area += scale
        break
      case OPS.paintImageXObjectRepeat:
        area += scale * Math.abs(args[1] * args[2]) * (args[3].length / 2)
        break
      case OPS.paintImageMaskXObjectRepeat:
        area += scale * areaScale(args.slice(1, 5)) * (args[5].length / 2)
        break
      case OPS.paintInlineImageXObjectGroup:
      case OPS.paintImageMaskXObjectGroup:
        for (const image of args[op === OPS.paintInlineImageXObjectGroup ? 1 : 0])
          area += scale * areaScale(image.transform)
        break
    }
    if (!Number.isFinite(area) || area > pageArea * SCAN_AREA_RATIO) return true
  }
  return false
}

export async function readRegistry(file: File) {
  const task = loadPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    const pdf = await task.promise
    if (pdf.numPages < 1 || pdf.numPages > 20) throw new Error()
    const pages: string[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      if (isScannedPage(page.view, await page.getOperatorList())) throw new Error()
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
  const doc = await PDFDocument.create({ updateMetadata: false })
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
