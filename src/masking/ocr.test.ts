import { createWorker, type Worker as OcrWorker } from 'tesseract.js'
import { createScanner } from './ocr'

vi.mock('tesseract.js', () => ({
  createWorker: vi.fn(),
  OEM: { LSTM_ONLY: 1 },
  PSM: { SINGLE_BLOCK: '6' },
}))
vi.mock('./ink', () => ({ inkRegions: () => [] }))

function worker() {
  const recognize = vi.fn().mockResolvedValue({ data: { blocks: [], confidence: 0 } })
  const terminate = vi.fn().mockResolvedValue({})
  const handle = {
    recognize,
    terminate,
    setParameters: vi.fn().mockResolvedValue({}),
  } as unknown as OcrWorker
  return { handle, recognize, terminate }
}
afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

it('uses only the local worker and releases it after the last page', async () => {
  const { handle, terminate } = worker()
  vi.mocked(createWorker).mockResolvedValue(handle)
  const scanner = createScanner()
  const canvas = document.createElement('canvas')
  const token = { text: '010-0000-0000', box: { x: 0.25, y: 0.1, width: 0.35, height: 0.06 } }
  await scanner.scan(canvas, [token], vi.fn())
  const result = await scanner.scan(canvas, [], vi.fn())
  expect(createWorker).toHaveBeenCalledOnce()
  const options = vi.mocked(createWorker).mock.calls[0]?.[2]
  for (const url of [options?.workerPath, options?.corePath, options?.langPath]) {
    expect(new URL(url!).origin).toBe(location.origin)
  }
  expect(result.regions).toEqual([])
  expect(result.warning).toBeTruthy()
  scanner.close()
  expect(terminate).toHaveBeenCalledOnce()
})

it('falls back to PDF hints on an OCR failure without exposing error contents', async () => {
  const { handle, recognize, terminate } = worker()
  recognize.mockRejectedValue(new Error('SOURCE_MARKER'))
  vi.mocked(createWorker).mockResolvedValue(handle)
  const scanner = createScanner()
  const result = await scanner.scan(
    document.createElement('canvas'),
    [{ text: '010-0000-0000', box: { x: 0.25, y: 0.1, width: 0.35, height: 0.06 } }],
    vi.fn(),
  )
  expect(result.regions.map((r) => r.kind)).toEqual(['phone'])
  expect(result.warning).toContain('직접')
  expect(JSON.stringify(result)).not.toContain('SOURCE_MARKER')
  expect(terminate).toHaveBeenCalledOnce()
})

it('closes a late worker if the scanner timed out before initialization', async () => {
  vi.useFakeTimers()
  let ready!: (w: OcrWorker) => void
  vi.mocked(createWorker).mockReturnValueOnce(
    new Promise((resolve) => {
      ready = resolve
    }),
  )
  const scanner = createScanner()
  const pending = scanner.scan(document.createElement('canvas'), [], vi.fn())
  await vi.advanceTimersByTimeAsync(61000)
  expect((await pending).warning).toContain('직접')
  const { handle, recognize, terminate } = worker()
  ready(handle)
  await Promise.resolve()
  expect(terminate).toHaveBeenCalledOnce()
  expect(recognize).not.toHaveBeenCalled()
})
