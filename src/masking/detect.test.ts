import { detectRegions, signatureCells, type Region, type Token } from './detect'

function token(text: string, x = 0.1, width = 0.35, y = 0.1): Token {
  return { text, box: { x, y, width, height: 0.02 } }
}

function kinds(text: string) {
  return detectRegions([[token(text)]]).map((r) => r.kind)
}

describe('printed signer beside a pen stroke', () => {
  const pen: Region = { kind: 'signature', x: 0.56, y: 0.77, width: 0.17, height: 0.06 }
  const fields: Region[] = [
    { kind: 'phone', x: 0.38, y: 0.58, width: 0.24, height: 0.04 },
    { kind: 'account', x: 0.385, y: 0.68, width: 0.24, height: 0.04 },
  ]
  it('covers the aligned value when OCR misses both the signature label and the name', () => {
    const [cell] = signatureCells([pen], fields, [])
    expect(cell?.kind).toBe('signature')
    expect(cell!.x).toBeLessThan(0.38)
    expect(cell!.x + cell!.width).toBeCloseTo(pen.x)
    expect(cell!.y).toBeGreaterThan(0.72)
    expect(cell!.y).toBeLessThan(0.78)
    expect(cell!.y + cell!.height).toBeGreaterThan(0.82)
  })
  it('does not extend a stamp, a pen on another row, or an unaligned column', () => {
    expect(signatureCells([{ ...pen, kind: 'seal' }], fields, [])).toEqual([])
    expect(signatureCells([{ ...pen, y: 0.91 }], fields, [])).toEqual([])
    expect(signatureCells([pen], [fields[0]!, { ...fields[1]!, x: 0.48 }], [])).toEqual([])
    expect(signatureCells([pen], [fields[0]!], [])).toEqual([])
  })
  it.each(['월세', '450,000원', '５０만원', '오십만원', '특약'])('keeps %s visible', (text) => {
    expect(signatureCells([pen], fields, [token(text, 0.39, 0.1, 0.79)])).toEqual([])
  })
})

it.each([
  '000101-0000000',
  '000101 0000000',
  '０００１０１－０＊＊＊＊＊＊',
  '주민등록번호 000101-0',
  '외국인등록번호: O0O1O1–0******',
  '00 01 01 - 0 ××××××',
  '000101-*******',
  '000101-***',
  '00****-*******',
])('recognizes a synthetic or partly hidden ID (%#)', (text) => {
  expect(kinds(text)).toEqual(['id'])
})

it.each([
  '010-0000-0000',
  'Ｏ１Ｏ–oooo–oooo',
  'OIO ００００ ００００',
  '010****0000',
  '0100000****',
  '010.0000.0000',
  'TEL 010-0000-0000',
  '011 000 0000',
  '02)000-0000',
  '(051) 0000-0000',
  '070-0000-0000',
  '+82 (0)10-0000-0000',
])('recognizes a synthetic phone number (%#)', (text) => {
  expect(kinds(text)).toEqual(['phone'])
})

it('covers all digit boxes even if the symbols were out of order or split at a dash', () => {
  const line = [
    token('전화번호', 0.04, 0.08),
    token('0000', 0.28, 0.07, 0.102),
    token('0', 0.14, 0.01),
    token('1', 0.15, 0.01),
    token('0', 0.16, 0.01),
    token('-', 0.17, 0.01),
    token('0000', 0.18, 0.07),
    token('-', 0.26, 0.01),
    token('보증금', 0.37, 0.05),
  ]
  const regions = detectRegions([line])
  expect(regions).toHaveLength(1)
  const r = regions[0]!
  expect(r.kind).toBe('phone')
  expect(r.x).toBeGreaterThan(0.12)
  expect(r.x).toBeLessThanOrEqual(0.14)
  expect(r.x + r.width).toBeGreaterThanOrEqual(0.35)
  expect(r.x + r.width).toBeLessThan(0.37)
  expect(r.y).toBeLessThanOrEqual(0.1)
  expect(r.y + r.height).toBeGreaterThanOrEqual(0.122)
})

it('does not join unrelated columns or rows', () => {
  expect(detectRegions([[token('000101', 0, 0.1), token('0000000', 0.6, 0.2)]])).toEqual([])
  expect(detectRegions([[token('010')], [token('0000-0000')]])).toEqual([])
  expect(detectRegions([[token('전화: 010', 0.08, 0.1), token('0000-0000', 0.386, 0.2)]])).toEqual(
    [],
  )
  expect(
    detectRegions([
      [token('계좌번호:', 0.08, 0.1), token('000-0000', 0.386, 0.1), token('0000', 0.65, 0.08)],
    ]),
  ).toEqual([])
  expect(detectRegions([[token('성명:', 0.08, 0.1), token('가상인', 0.85, 0.1)]])).toEqual([])
})

it('keeps adjacent ID and phone masks on their own columns even across a narrow gap', () => {
  const regions = detectRegions([
    [token('000101-0000000', 0.1, 0.21), token('010-0000-0000', 0.36, 0.2)],
  ])
  expect(regions.map((r) => r.kind)).toEqual(['id', 'phone'])
  expect(regions[0]!.x + regions[0]!.width).toBeCloseTo(0.315)
  expect(regions[1]!.x).toBeCloseTo(0.355)
})

it('distinguishes spaces within one number from the gap between complete numbers', () => {
  expect(kinds('전화번호 010-0000-0000 010-0000-0000')).toEqual(['phone', 'phone'])
  expect(kinds('성명 가상인 00 01 01 0000000 010 0000 0000')).toEqual(['name', 'id', 'phone'])
  expect(kinds('010 0000 0000 000101-*******')).toEqual(['phone', 'id'])
  expect(kinds('0100000000001000000000')).toEqual([])
  expect(kinds('계약기간 20261221 20271221 보증금 1001010000000 01000000000원')).toEqual([])
})

it.each([
  ['성명', ':', 0.17, '김가상', 'name'],
  ['임대인', ':', 0.17, '가상인', 'name'],
  ['주소', '：', 0.24, '예시시 가상로 77', 'address'],
  ['계좌번호', '：', 0.22, '000-0000-0000', 'account'],
  ['계좌번호', ':', 0.22, 'O0O–00OO-0O00', 'account'],
  ['서명', '：', 0.2, '가상인', 'signature'],
  ['서명', ';', 0.2, '가상인', 'signature'],
  ['주소', '；', 0.2, '예시시 가상로 77', 'address'],
  ['성병', ':', 0.2, '김가상', 'name'],
  ['서병', '；', 0.2, '김가상', 'signature'],
  ['주초', ':', 0.2, '예시시 가상로 77', 'address'],
  ['서명', ';', 0.2, '가상인ABC', 'signature'],
  ['서명', ':', 0.2, '한가상', 'signature'],
  ['주민등록번호', ':', 0.24, 'O0O1O1-0', 'id'],
  ['연락처', ':', 0.2, 'OIO-0000-OO00', 'phone'],
] as const)(
  'covers only the value across a wide form gap for %s (%#)',
  (label, colon, x, value, kind) => {
    const glyphs = (text: string, left: number) =>
      [...text].map((c, i) => token(c, left + i * 0.016, 0.013))
    const row = [...glyphs(label, 0.08), token(colon, x, 0.006), ...glyphs(value, 0.386)]
    const regions = detectRegions([row])
    expect(regions).toHaveLength(1)
    const region = regions[0]!
    expect(region.kind).toBe(kind)
    expect(region.x).toBeGreaterThan(x + 0.006)
    expect(region.x).toBeLessThanOrEqual(0.386)
    expect(region.x + region.width).toBeGreaterThanOrEqual(
      0.386 + (value.length - 1) * 0.016 + 0.013,
    )
  },
)

it('keeps each field bounded by the next label and masks only its value', () => {
  const regions = detectRegions([
    [
      token('임대인 주 소', 0.02, 0.1),
      token('가상시 예시로 0', 0.13, 0.15),
      token('성 명', 0.3, 0.05),
      token('가상인', 0.36, 0.05),
      token('(인)', 0.45, 0.03),
      token('보증금', 0.54, 0.08),
      token('금 5000만원', 0.63, 0.2),
    ],
  ])
  expect(regions.map((r) => r.kind)).toEqual(['address', 'name'])
  expect(regions[0]!.x).toBeGreaterThan(0.12)
  expect(regions[0]!.x + regions[0]!.width).toBeLessThan(0.3)
  expect(regions[1]!.x + regions[1]!.width).toBeLessThan(0.45)
})

it.each([
  ['성명', '박견본', '정예시', 'name'],
  ['주소', '가상시 그림로 44', '가상시 표본길 4', 'address'],
  ['연락처', '01000000404', '010.0000.0440', 'phone'],
  ['주민등록번호', '7701010000000', '0004040000000', 'id'],
] as const)('covers both values separately under a shared %s row label', (label, a, b, kind) => {
  const row = [token(label, 0.09, 0.08), token(a, 0.3, 0.15), token(b, 0.63, 0.15)]
  const regions = detectRegions([row])
  expect(regions.map((r) => r.kind)).toEqual([kind, kind])
  for (const [index, x] of [0.3, 0.63].entries()) {
    const box = regions[index]!
    expect(box.x).toBeGreaterThan(x - 0.02)
    expect(box.x).toBeLessThanOrEqual(x)
    expect(box.x + box.width).toBeGreaterThanOrEqual(x + 0.15)
    expect(box.x + box.width).toBeLessThan(x + 0.17)
  }
})

it('does not treat unrelated fields or a property address as another party', () => {
  const regions = detectRegions([
    [token('성명', 0.09, 0.04), token('김가상', 0.3, 0.06), token('월세', 0.63, 0.04)],
    [token('성명 김가상', 0.09, 0.18), token('별도약정', 0.63, 0.1)],
    [
      token('목적물 주소', 0.09, 0.1),
      token('가상시 예시로 1', 0.3, 0.15),
      token('가상시 표본길 4', 0.63, 0.15),
    ],
  ])
  expect(regions.map((r) => r.kind)).toEqual(['name', 'name'])
})

it('masks the printed signer when the separator is misread, without covering other cells', () => {
  const regions = detectRegions([
    [
      token('서명', 0.08, 0.055),
      token(';', 0.16, 0.005),
      token('가인', 0.386, 0.09),
      token('보증금', 0.56, 0.08),
      token('500만원', 0.7, 0.1),
    ],
  ])
  expect(regions).toHaveLength(1)
  const [signer] = regions
  expect(signer!.kind).toBe('signature')
  expect(signer!.x).toBeGreaterThan(0.165)
  expect(signer!.x).toBeLessThanOrEqual(0.386)
  expect(signer!.x + signer!.width).toBeGreaterThanOrEqual(0.476)
  expect(signer!.x + signer!.width).toBeLessThan(0.56)
})

it('leaves empty signature fields, unrelated sentences and distant columns visible', () => {
  expect(kinds('서명 ; 보증금 500만원')).toEqual([])
  expect(detectRegions([[token('서명;', 0.08, 0.06), token('500만원', 0.39, 0.09)]])).toEqual([])
  expect(kinds('성병: 예방교육')).toEqual([])
  expect(detectRegions([[token('주초:', 0.08, 0.06), token('월요일 12일', 0.39, 0.09)]])).toEqual(
    [],
  )
  expect(detectRegions([[token('서명;', 0.08, 0.06), token('가상인', 0.75, 0.09)]])).toEqual([])
})

it('finds a wide handwritten mark in a separate confirmation cell, preserving nearby amounts', () => {
  const label = token('확인 표시', 0.08, 0.08)
  const mark = token('72', 0.29, 0.12)
  const masks = detectRegions([[label, mark, token('월세 390,000원', 0.6, 0.22)]])
  expect(masks).toHaveLength(1)
  expect(masks[0]!.kind).toBe('signature')
  expect(masks[0]!.x).toBeGreaterThan(0.16)
  expect(masks[0]!.x).toBeLessThanOrEqual(0.29)
  expect(masks[0]!.x + masks[0]!.width).toBeGreaterThanOrEqual(0.41)
  expect(masks[0]!.x + masks[0]!.width).toBeLessThan(0.6)
  for (const value of [
    token('72', 0.29, 0.029),
    token('대상', 0.29, 0.12),
    token('30만원', 0.29, 0.12),
    token('72', 0.78, 0.12),
    token('72', 0.29, 0.12, 0.2),
  ]) {
    expect(detectRegions([[label, value]])).toEqual([])
  }
  expect(kinds('확인 표시를 해 주세요')).toEqual([])
})

it('keeps signature labels visible and masks the actual pen strokes recognized as characters', () => {
  const regions = detectRegions([
    [token('임대인 서명', 0.09, 0.09), token('ob—', 0.3, 0.08), token('날인', 0.6, 0.06)],
    [token('서명', 0.09, 0.04), token('2047', 0.3, 0.12)],
    [token('서명 또는 날인', 0.09, 0.15), token('4202', 0.35, 0.07)],
  ])
  expect(regions.map((r) => r.kind)).toEqual(['signature', 'signature', 'signature'])
  for (const r of regions) {
    expect(r.x).toBeGreaterThan(0.24)
    expect(r.x + r.width).toBeLessThan(0.6)
  }
})

it('recognizes labelled fields in a single PDF text fragment', () => {
  expect(kinds('000-0000-0000')).toEqual(['account'])
  expect(kinds('000-00-000000')).toEqual(['account'])
  expect(kinds('2026-12-21')).toEqual([])
  expect(kinds('010-0000-0000')).toEqual(['phone'])
  expect(kinds('서명 : Hegel _ ,\\')).toEqual(['signature'])
  expect(kinds('계좌번호 가상은행 000-0000-000000 예금주 가상인')).toEqual(['account', 'name'])
  expect(kinds('임차인 성명 가 상 인 서명 또는 날인')).toEqual(['name'])
  expect(kinds('소유자 가상인 000101-*******')).toEqual(['name', 'id'])
  expect(kinds('임대인: 가상인 전화 010-0000-0000')).toEqual(['name', 'phone'])
  expect(kinds('성명(상호) 가상인 (인)')).toEqual(['name'])
  expect(kinds('성명 가상인 / 주민등록번호 000101-*******')).toEqual(['name', 'id'])
  expect(kinds('주민등록번호 | 000101-******* | 전화 010-0000-0000 | 성명 가상인 |')).toEqual([
    'id',
    'phone',
    'name',
  ])
})

it.each([
  '채권최고액 금120,000,000원',
  '보증금 1000000000000원',
  '보증금 1001010000000',
  '계좌로 1000000000원을 송금한다',
  '월세 01000000000원',
  '계약일 2026.12.21 잔금 2027-01-01',
  '계약기간 20261221~20271221',
  '전용면적 40.20㎡ 101동 101호',
  '등기접수번호 12345678901234',
  '임대차 목적물 주소 가상시 예시로 0',
  '부동산의 주소 가상시 예시로 0',
  '임대차 대상 주소 가상시 예시로 0',
  '부동산 소재지 가상시 예시로 0',
  '03 임대인 인적 사항',
  '03 임차인 확인',
  '03 임차인 인적 사항',
  '임대인 서명',
  '임차인 서명 또는 날인',
  '서명',
  '날인',
  '서명 또는 날인',
  '임대인과 임차인이 서명한다',
  '임대인은 임차인에게 보증금을 반환한다',
])('leaves unrelated contract evidence visible (%#)', (text) => {
  expect(kinds(text)).toEqual([])
})

it('clips padding to the page and ignores empty or invalid OCR boxes', () => {
  const regions = detectRegions([
    [token('성명', 0, 0), token('전화', NaN), token('  ')],
    [token('000101-*******', 0, 0.2, 0)],
    [token('010-0000-0000', 0.8, 0.2, 0.98)],
  ])
  expect(regions).toHaveLength(2)
  expect(regions[0]).toMatchObject({ x: 0, y: 0 })
  expect(regions[1]!.x + regions[1]!.width).toBe(1)
  expect(regions[1]!.y + regions[1]!.height).toBe(1)
})
