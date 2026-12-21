import { findInk } from './ink'

function raster() {
  const width = 600,
    height = 800
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  function mark(x: number, y: number, red: boolean) {
    data.set(red ? [180, 30, 35, 255] : [30, 30, 155, 255], (y * width + x) * 4)
  }
  return { width, height, data, mark }
}

it('locates red stamp and blue pen candidates without reading text', () => {
  const page = raster()
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 80; x++) {
      if (x < 5 || x > 74 || y < 5 || y > 74) page.mark(490 + x, 600 + y, true)
    }
  for (let i = 0; i < 120; i++) {
    for (let w = 0; w < 4; w++)
      page.mark(i + 100, 610 + Math.round(Math.sin(i / 12) * 19) + w, false)
  }
  const results = findInk(page)
  expect(results.map((r) => r.kind)).toEqual(['seal', 'signature'])
  const [stamp, signature] = results
  expect(stamp!.x).toBeLessThan(490 / page.width)
  expect(stamp!.x + stamp!.width).toBeGreaterThan(570 / page.width)
  expect(signature!.y).toBeLessThan(591 / page.height)
  expect(signature!.y + signature!.height).toBeGreaterThan(632 / page.height)
})

it('ignores small noise, a full-width line and monochrome text', () => {
  const page = raster()
  page.mark(599, 799, true)
  for (let x = 0; x < 600; x++) page.mark(x, 10, false)
  page.data.fill(40, 600 * 4 * 100, 600 * 4 * 120)
  expect(findInk(page)).toEqual([])
})

it('does not treat short blue headings or brown table labels as signatures and stamps', () => {
  const { data, width, height } = raster()
  // 갈색 표제 두 글자와 푸른 제목 한 줄을 본뜬 획
  for (const x of [80, 92, 104, 116]) {
    for (let y = 200; y < 232; y++) data.set([119, 68, 33, 255], (y * width + x) * 4)
  }
  for (let x = 40; x < 86; x += 3) {
    for (let y = 40; y < 52; y++) data.set([40, 79, 137, 255], (y * width + x) * 4)
  }
  expect(findInk({ data, width, height })).toEqual([])
})
