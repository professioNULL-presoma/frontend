import type { Region } from './detect'

// OCR에 글자로 잡히지 않는 붉은 도장과 푸른 펜 자국을 편집 가능한 후보로 제시한다.
// 작은 축소본에서 잉크가 모인 칸을 연결한다. 원본과 내보낼 캔버스는 건드리지 않는다.
export function inkRegions(canvas: HTMLCanvasElement): Region[] {
  const thumb = document.createElement('canvas')
  const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height))
  thumb.width = Math.max(1, Math.round(canvas.width * scale))
  thumb.height = Math.max(1, Math.round(canvas.height * scale))
  const ctx = thumb.getContext('2d')
  if (!ctx) return []
  ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height)
  const data = ctx.getImageData(0, 0, thumb.width, thumb.height)
  thumb.width = thumb.height = 0
  return findInk(data)
}

export function findInk({
  width,
  height,
  data,
}: Pick<ImageData, 'width' | 'height' | 'data'>): Region[] {
  const step = Math.max(3, Math.round(Math.min(width, height) / 150))
  const columns = Math.ceil(width / step),
    rows = Math.ceil(height / step)
  const red = new Uint16Array(columns * rows)
  const blue = new Uint16Array(columns * rows)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pos = (y * width + x) * 4
      const r = data[pos]!,
        g = data[pos + 1]!,
        b = data[pos + 2]!
      const cell = Math.floor(y / step) * columns + Math.floor(x / step)
      // 갈색으로 인쇄한 표 머리글은 녹색과 파란색의 차이도 크다.
      if (r > 95 && r - Math.max(g, b) > 48 && g - b < (r - g) * 0.6) red[cell]!++
      else if (b > 95 && b - r > 65 && b - g > 45) blue[cell]!++
    }
  }
  const regions: Region[] = []
  for (const cells of [red, blue]) {
    const seal = cells === red
    for (let i = 0; i < cells.length; i++) {
      if (!cells[i]) continue
      const stack = [i]
      let left = columns,
        right = 0,
        top = rows,
        bottom = 0,
        pixels = 0
      while (stack.length) {
        const cell = stack.pop()!
        if (!cells[cell]) continue
        pixels += cells[cell]!
        cells[cell] = 0
        const x = cell % columns,
          y = Math.floor(cell / columns)
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
        for (let row = Math.max(y - 2, 0); row <= Math.min(rows - 1, y + 2); row++) {
          for (let col = Math.max(x - 2, 0); col <= Math.min(columns - 1, x + 2); col++) {
            const neighbor = row * columns + col
            if (cells[neighbor]) stack.push(neighbor)
          }
        }
      }
      const w = (right - left) * step,
        h = (bottom - top) * step
      const density = pixels / (w * h)
      if (
        w < width * 0.025 ||
        // 축소본에서 본문 한 줄 높이의 작은 색 글자·구분 번호는 제외한다.
        h < height * 0.019 ||
        h > height * 0.2 ||
        density < 0.02 ||
        density > 0.75
      )
        continue
      if (
        seal
          ? w > width * 0.23 || w / h < 0.55 || w / h > 1.8
          : w > width * 0.36 || w / h < 1.3 || w / h > 6
      )
        continue
      const x = Math.max(0, ((left - 1) * step) / width),
        y = Math.max(0, ((top - 1) * step) / height)
      regions.push({
        kind: seal ? 'seal' : 'signature',
        x,
        y,
        width: Math.min(1, ((right + 1) * step) / width) - x,
        height: Math.min(1, ((bottom + 1) * step) / height) - y,
      })
    }
  }
  return regions
}
