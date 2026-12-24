import { PDFDocument } from 'pdf-lib'
import { buildDocument, encodePage, openPages, renderPreview, textTokens } from './pages'
import { loadPdf } from './pdf'

vi.mock('./pdf', () => ({ loadPdf: vi.fn() }))

const photo = new File(['SAMPLE'], 'original.jpg', { type: 'image/jpeg' })
const pdf = new File(['SAMPLE'], 'original.pdf', { type: 'application/pdf' })
const box = { x: 0.251, y: 0.15, width: 0.251, height: 0.1 }

function drawing() {
  const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )
  return context
}

function pdfSource(count = 1) {
  const page = {
    cleanup: vi.fn(),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    getViewport: ({ scale }: { scale: number }) => ({
      width: 720 * scale,
      height: 540 * scale,
      scale,
      userUnit: 1,
      rotation: 0,
      convertToViewportPoint: (x: number, y: number) => [x * scale, (540 - y) * scale],
    }),
    getTextContent: async () => ({
      styles: {},
      items: [
        { str: 'SAMPLE', dir: 'ltr', transform: [10, 0, 0, 10, 72, 270], width: 144, height: 10 },
        { str: 'vertical', dir: 'ttb', transform: [0, 10, 10, 0, 72, 270], width: 144, height: 10 },
      ],
    }),
  }
  const getPage = vi.fn().mockResolvedValue(page)
  const destroy = vi.fn().mockResolvedValue(undefined)
  vi.mocked(loadPdf).mockReturnValue({
    promise: Promise.resolve({ numPages: count, getPage }),
    destroy,
  } as unknown as ReturnType<typeof loadPdf>)
  return { page, getPage, destroy }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('decodes one photo at a time, respects EXIF orientation, bounds resolution and releases the bitmap', async () => {
  const bitmap = { width: 4000, height: 3000, close: vi.fn() }
  const create = vi.fn().mockResolvedValue(bitmap)
  vi.stubGlobal('createImageBitmap', create)
  const context = drawing()
  const source = await openPages([photo, photo])
  expect(source.count).toBe(2)
  expect(create).not.toHaveBeenCalled()
  const canvas = await source.render(1)
  expect(create).toHaveBeenCalledWith(photo, { imageOrientation: 'from-image' })
  expect(context.fillStyle).toBe('white')
  expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, canvas.width, canvas.height)
  expect(canvas.width).toBeLessThanOrEqual(3000)
  expect(canvas.width / canvas.height).toBeCloseTo(4 / 3)
  expect(textTokens(canvas)).toEqual([])
  expect(bitmap.close).toHaveBeenCalledOnce()
  await expect(source.render(2)).rejects.toThrow()
  source.close()
  await expect(source.render(0)).rejects.toThrow()
})

it('rejects invalid or oversized sources and cleans up when opening or rendering fails', async () => {
  await expect(openPages([photo, pdf])).rejects.toThrow()
  await expect(openPages(Array(21).fill(photo))).rejects.toThrow()
  await expect(openPages([])).rejects.toThrow()
  const oversized = new File(['SAMPLE'], 'large.png', { type: 'image/png' })
  Object.defineProperty(oversized, 'size', { value: 20_000_001 })
  await expect(openPages([oversized])).rejects.toThrow()
  const { destroy } = pdfSource(21)
  await expect(openPages([pdf])).rejects.toThrow()
  expect(destroy).toHaveBeenCalledOnce()
  const bitmap = { width: 6000, height: 4001, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  await expect(renderPreview(photo, 0)).rejects.toThrow()
  expect(bitmap.close).toHaveBeenCalledOnce()
})

it('renders the requested PDF page with horizontal text hints and closes the preview', async () => {
  drawing()
  const { getPage, page, destroy } = pdfSource(2)
  const canvas = await renderPreview(pdf, 1)
  expect(getPage).toHaveBeenCalledWith(2)
  expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith('2d', { alpha: true })
  expect(canvas.width).toBe(2000)
  expect(page.render).toHaveBeenCalledWith(expect.objectContaining({ canvas, background: 'white' }))
  expect(page.cleanup).toHaveBeenCalledOnce()
  expect(destroy).toHaveBeenCalledOnce()
  const result = textTokens(canvas)
  expect(result).toHaveLength(1)
  expect(result[0]?.text).toBe('SAMPLE')
  expect(result[0]?.box.x).toBeCloseTo(0.1)
  expect(result[0]?.box.width).toBeCloseTo(0.2)
  expect(result[0]?.box.y).toBeLessThan(0.5)
})

it('rounds opaque masks outwards on a separate canvas and only returns re-encoded bytes', async () => {
  const input = document.createElement('canvas')
  input.width = input.height = 100
  const context = drawing()
  const convert = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation((callback, type) => callback(new Blob(['NEW'], { type })))
  const image = await encodePage(input, [box])
  expect(context.drawImage).toHaveBeenCalledWith(input, 0, 0)
  expect(context.fillStyle).toBe('black')
  expect(context.fillRect).toHaveBeenLastCalledWith(25, 15, 26, 10)
  expect(convert.mock.instances[0]).not.toBe(input)
  expect(input.width).toBe(100)
  const output = await buildDocument([image], false)
  expect(output.name).toBe('masked-1.png')
  expect(output.type).toBe('image/png')
  expect(await output.text()).toBe('NEW')
  expect((await encodePage(input, [box], true)).type).toBe('image/jpeg')
})

it('rejects original data, invalid regions, failed encoding and invalid page counts', async () => {
  drawing()
  const canvas = document.createElement('canvas')
  const convert = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation((callback) => callback(null))
  await expect(encodePage(canvas, [{ ...box, x: NaN }])).rejects.toThrow()
  await expect(encodePage(canvas, [{ ...box, height: 2 }])).rejects.toThrow()
  expect(convert).not.toHaveBeenCalled()
  await expect(encodePage(canvas, [box])).rejects.toThrow()
  await expect(buildDocument([photo], true)).rejects.toThrow()
  await expect(buildDocument([], false)).rejects.toThrow()
})

it('creates a new multi-page PDF without source metadata or file names', async () => {
  drawing()
  // A synthetic 18 × 9 PNG with one black rectangle.
  const pixels = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAABIAAAAJCAYAAAA/33wPAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAeSURBVCiRY2RgYPjPQBxgxCfJRKQhBMEwNmgUEAYAoOwBCijubkoAAAAASUVORK5CYII=',
    ),
    (c) => c.charCodeAt(0),
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
    callback(new Blob([pixels], { type: 'image/png' })),
  )
  const image = await encodePage(document.createElement('canvas'), [box])
  await expect(buildDocument([image, image], false)).rejects.toThrow()
  await expect(buildDocument(Array(21).fill(image), true)).rejects.toThrow()
  const output = await buildDocument([image, image], true)
  expect(output.name).toBe('masked-document.pdf')
  expect(output.type).toBe('application/pdf')
  const result = await PDFDocument.load(new Uint8Array(await output.arrayBuffer()), {
    updateMetadata: false,
  })
  expect(result.getPageCount()).toBe(2)
  expect(result.getAuthor()).toBeUndefined()
  expect(result.getTitle()).toBeUndefined()
  expect(result.getPage(0).getWidth()).toBeCloseTo((18 * 72) / 200)
})
