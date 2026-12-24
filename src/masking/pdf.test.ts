import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { SCAN_AREA_RATIO, isScannedPage } from './pdf'

// A4 (pt). 이미지는 단위 정사각형을 transform 으로 늘려 그린다.
const A4 = [0, 0, 595, 842]
const pageArea = 595 * 842

/** w×h(pt) 이미지들을 그리는 연산 목록 */
function draw(...images: [w: number, h: number][]) {
  const fnArray: number[] = []
  const argsArray: unknown[] = []
  for (const [w, h] of images) {
    fnArray.push(OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore)
    argsArray.push(null, [w, 0, 0, h, 0, 0], ['img'], null)
  }
  return { fnArray, argsArray }
}

/** 쪽 면적의 ratio 만큼 덮는 정사각형 이미지 한 장 */
const square = (ratio: number): [number, number] => {
  const side = Math.sqrt(pageArea * ratio)
  return [side, side]
}

describe('isScannedPage', () => {
  it('인터넷등기소 첫 쪽의 QR(38pt)·띠(140×17pt)만 있으면 통과한다', () => {
    expect(isScannedPage(A4, draw([38, 38], [140, 17]))).toBe(false)
  })

  it('이미지가 없는 쪽은 통과한다', () => {
    expect(isScannedPage(A4, draw())).toBe(false)
  })

  it(`이미지 면적이 쪽의 ${SCAN_AREA_RATIO * 100}%를 넘을 때만 막는다`, () => {
    expect(SCAN_AREA_RATIO).toBe(0.3)
    expect(isScannedPage(A4, draw(square(0.29)))).toBe(false)
    expect(isScannedPage(A4, draw(square(0.31)))).toBe(true)
  })

  it('여러 조각으로 나뉜 스캔도 면적을 합쳐서 막는다', () => {
    // 한 조각은 10%지만 네 조각 합은 40%
    expect(isScannedPage(A4, draw(...Array.from({ length: 4 }, () => square(0.1))))).toBe(true)
  })

  it('쪽 전체가 이미지인 스캔본은 막는다', () => {
    expect(isScannedPage(A4, draw([595, 842]))).toBe(true)
  })

  it('save/restore 밖의 변환은 다음 이미지에 이어지지 않는다', () => {
    // 첫 이미지 뒤 restore 로 배율이 돌아와야 두 번째 작은 이미지가 작게 계산된다
    expect(isScannedPage(A4, draw([300, 300], [38, 38]))).toBe(false)
  })

  it('면적을 알 수 없는 쪽은 막는다', () => {
    expect(isScannedPage([0, 0, 0, 0], draw())).toBe(true)
  })
})
