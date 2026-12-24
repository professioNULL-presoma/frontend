import { createWorker, OEM, PSM, type Block, type Worker as OcrWorker } from 'tesseract.js'
import { detectRegions, signatureCells, type Region, type Token } from './detect'
import { inkRegions } from './ink'

// PDF 텍스트 조각은 화면에서 같은 줄에 놓인 것끼리 묶는다.
function pdfLines(tokens: Token[]) {
  const lines: Token[][] = []
  const middle = ({ box }: Token) => box.y + box.height / 2
  for (const token of tokens.slice().sort((a, b) => middle(a) - middle(b))) {
    const row = lines.at(-1)
    const prev = row?.[0]
    if (
      row &&
      prev &&
      middle(token) - middle(prev) < Math.max(prev.box.height, token.box.height) * 0.5
    )
      row.push(token)
    else lines.push([token])
  }
  return lines.map((row) => row.sort((a, b) => a.box.x - b.box.x))
}

function linesFromBlocks(blocks: Block[], width: number, height: number): Token[][] {
  return blocks.flatMap((b) =>
    b.paragraphs.flatMap((p) =>
      p.lines.map((l) =>
        l.words.flatMap((w) => {
          const symbols = w.symbols?.length ? w.symbols : [w]
          return symbols.map(({ text, bbox: { x0, y0, x1, y1 } }) => ({
            text,
            box: {
              x: x0 / width,
              y: y0 / height,
              width: (x1 - x0) / width,
              height: (y1 - y0) / height,
            },
          }))
        }),
      ),
    ),
  )
}

function combine(ocr: Region[], embedded: Region[]) {
  const result = ocr.slice()
  for (const item of embedded) {
    const match = result.findIndex((r) => {
      const overlapX = Math.min(r.x + r.width, item.x + item.width) - Math.max(r.x, item.x)
      const overlapY = Math.min(r.y + r.height, item.y + item.height) - Math.max(r.y, item.y)
      return (
        (r.kind === item.kind ||
          (r.kind === 'signature' && item.kind === 'seal') ||
          (r.kind === 'seal' && item.kind === 'signature')) &&
        overlapX > 0.55 * Math.min(r.width, item.width) &&
        overlapY > 0.55 * Math.min(r.height, item.height)
      )
    })
    const r = result[match]
    if (!r) {
      result.push(item)
      continue
    }
    const x = Math.min(r.x, item.x),
      y = Math.min(r.y, item.y)
    result[match] = {
      // 날인 글자와 실제 도장이 겹쳐도 한 번에 선택·해제할 수 있게 한다.
      kind: item.kind === 'seal' ? 'seal' : r.kind,
      x,
      y,
      width: Math.max(r.x + r.width, item.x + item.width) - x,
      height: Math.max(r.y + r.height, item.y + item.height) - y,
    }
  }
  return result
}

export type Detection = { regions: Region[]; warning?: string }

// 한 문서에 워커 하나를 쓰고 닫을 때 함께 종료한다. 인식한 원문은 UI나 로그로 보내지 않는다.
export function createScanner() {
  let worker: OcrWorker | undefined
  let closed = false
  let interrupt: (() => void) | undefined
  let report: ((percent: number) => void) | undefined
  async function scan(
    canvas: HTMLCanvasElement,
    tokens: Token[],
    progress: (percent: number) => void,
  ): Promise<Detection> {
    const ink = inkRegions(canvas)
    const local = combine(detectRegions(pdfLines(tokens)), ink)
    report = progress
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = new Promise<never>((_, reject) => {
      interrupt = () => reject(new Error('OCR unavailable'))
      timer = setTimeout(interrupt, 60000)
    })
    try {
      if (!worker) {
        const root = new URL(import.meta.env.BASE_URL + 'ocr/', location.origin).href
        const loading = createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
          workerPath: root + 'worker.min.js',
          langPath: root,
          corePath: root,
          workerBlobURL: false,
          errorHandler: () => interrupt?.(),
          logger: ({ status, progress: value }) => {
            if (!closed && status === 'recognizing text') report?.(Math.round(value * 100))
          },
        })
        let waiting = true
        loading.then(
          (w) => {
            if (closed || !waiting) void w.terminate()
          },
          () => {},
        )
        try {
          worker = await Promise.race([loading, stop])
        } finally {
          waiting = false
        }
        if (closed) throw new Error()
        await Promise.race([
          worker.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
            user_defined_dpi: '200',
          }),
          stop,
        ])
      }
      const { data } = await Promise.race([worker.recognize(canvas, {}, { blocks: true }), stop])
      const lines = linesFromBlocks(data.blocks ?? [], canvas.width, canvas.height)
      const detected = combine(detectRegions(lines), local)
      const regions = combine(detected, signatureCells(ink, detected, [...tokens, ...lines.flat()]))
      regions.sort((a, b) => a.y - b.y || a.x - b.x)
      const warning =
        !lines.length || data.confidence < 55
          ? '글자가 잘 보이지 않는 곳이 있어요. 빠진 부분을 직접 가려 주세요.'
          : undefined
      return { regions, warning }
    } catch {
      void worker?.terminate()
      worker = undefined
      return {
        regions: local,
        warning: '자동 인식을 마치지 못했어요. 모든 개인정보를 직접 확인하고 가려 주세요.',
      }
    } finally {
      clearTimeout(timer)
      report = undefined
      interrupt = undefined
    }
  }
  return {
    scan,
    close: () => {
      closed = true
      interrupt?.()
      void worker?.terminate()
      worker = undefined
    },
  }
}
