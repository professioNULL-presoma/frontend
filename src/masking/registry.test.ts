import { registryPreview } from './registry'

const page = [
  '등기사항전부증명서 (가상 문서)',
  '【 표 제 부 】 (전유부분의 건물의 표시)',
  '1 2018년1월1일 제3층 제301호 가상주소',
  '[갑구]',
  '순위번호 등기목적 접수 권리자 및 기타사항',
  '1 소유권이전 2019년5월14일 소유자 TESTMASK 연락처 SAMPLE',
  '[을구]',
].join('\n')
const mortgage = '1 근저당권설정 2024년3월2일 채권최고액 금120,000,000원 채무자 OTHER'

it('keeps only registry evidence and never copies free text or private fields', () => {
  expect(registryPreview([page, mortgage])).toEqual([
    [
      '등기사항전부증명서',
      '[표제부]',
      '전유부분',
      '건물의표시',
      '1 2018년1월1일 제3층제301호',
      '[갑구]',
      '1 소유권이전 2019년5월14일',
      '[을구]',
    ],
    ['1 근저당권설정 2024년3월2일 채권최고액금120,000,000원'],
  ])
})
it('preserves explicit empty records and supported cancellation rows', () => {
  expect(registryPreview([page + '\n기록사항 없음'])[0]?.at(-1)).toBe('기록사항없음')
  const row = '2 1번근저당권설정등기말소 2024년4월1일'
  expect(registryPreview([page, mortgage + '\n' + row])[1]?.at(-1)).toBe(row)
})
it.each(['9번', '2-1번', '등기명의인표시변경', '일부', '일부말소', '2번근저당권설정'])(
  'rejects a mortgage cancellation with extra text after the receipt date (%#)',
  (tail) => {
    const row = '2 1번근저당권설정등기말소 2026년12월20일 ' + tail
    expect(() => registryPreview([page, mortgage + '\n' + row])).toThrow('unsupported registry')
  },
)

it('keeps the exact supplementary rank in a single cancellation', () => {
  const change = '1-1 1번근저당권변경 2025년1월1일 채권최고액 금80,000,000원'
  const row = '2 1-1번근저당권변경등기말소 2026년12월20일'
  expect(registryPreview([page, [mortgage, change, row].join('\n')])[1]?.at(-1)).toBe(row)
})

it('does not discard an additional trust cancellation target', () => {
  const trust = '2 신탁 2025년6월10일\n3 2번신탁등기말소 2026년12월20일'
  const doc = page.replace('[을구]', trust + '\n[을구]')
  expect(registryPreview([doc, mortgage])[0]).toContain('3 2번신탁등기말소 2026년12월20일')
  expect(() => registryPreview([doc.replace('20일', '20일 9번'), mortgage])).toThrow(
    'unsupported registry',
  )
})

it.each([
  '',
  '기록사항없음\n' + mortgage,
  mortgage + '\n기록사항없음',
  '1 근저당권설정 2024년3월2일 채권최고액 금120,00원',
  '1 근저당권설정 2024년3월2일',
  mortgage + ' 채권최고액 금100원',
  '1 미지원권리 2024년3월2일',
  '1 근저당권설정말소 2024년4월1일',
  mortgage + ' 일부말소',
  mortgage + '\n2 가압류',
  mortgage + '\n[을구] 기록사항없음',
])('rejects unknown, lost, or contradictory entries (%#)', (entry) => {
  expect(() => registryPreview([page, entry])).toThrow('unsupported registry')
})
it('rejects an input missing a section or an entry', () => {
  expect(() => registryPreview([page])).toThrow()
  expect(() => registryPreview([page.replace('[갑구]', ''), mortgage])).toThrow()
})

it.each([
  '채권최고액 금***원 채권최고액 금25,000,000원',
  '채권최고액 금15,000,000원 금25,000,000원',
  '채권최고액 금15,000,000원 금***원',
  '금***원 채권최고액 금25,000,000원',
  '채권최고액 금15,000,000원 25,000,000원',
  '채권최고액 금15,000,000원 9번',
])('does not discard another amount or rank when masking debt (%#)', (tail) => {
  const row = '1 근저당권설정 2026년1월1일 ' + tail
  expect(() => registryPreview([page, row])).toThrow('unsupported registry')
})

it('requires an unambiguous transfer reference to an existing mortgage', () => {
  const row = '1-1 1번근저당권이전 2026년1월1일'
  const linked = [mortgage, row].join('\n')
  expect(registryPreview([page, linked])[1]?.at(-1)).toBe(row)
  for (const unknown of [
    row,
    row.replace('1번', ''),
    linked + ' 9번',
    linked.replace('1번', '9번'),
  ]) {
    expect(() => registryPreview([page, unknown])).toThrow('unsupported registry')
  }
})

it.each(['000101-0000000', '0001010000000', '12345', '1-1234', '0', '1번2'])(
  'rejects a private identifier or malformed rank in the purpose (%#)',
  (rank) => {
    const owner = page.replace('소유권이전', rank + '번 소유권이전')
    expect(() => registryPreview([owner, mortgage])).toThrow('unsupported registry')
    const cancel = '2 ' + rank + '번근저당권설정등기말소 2025년1월1일'
    expect(() => registryPreview([page, mortgage, cancel])).toThrow('unsupported registry')
  },
)

it('normalizes non-cancellation purposes and retains references across pages', () => {
  const owner = page.replace('소유권이전', '소유권이전등기')
  const loan = mortgage.replace('근저당권설정', '근저당권설정등기')
  const transfer = '1-1 1번근저당권이전등기 2025년1월1일'
  const change = '1-2 1번근저당권변경등기 2025년2월1일 채권최고액 금100원'
  const cancel = '2 1-2번근저당권변경등기말소 2025년3월1일'
  const result = registryPreview([owner, loan, [transfer, change, cancel].join('\n')])
  expect(result[0]).toContain('1 소유권이전 2019년5월14일')
  expect(result[1]).toEqual(['1 근저당권설정 2024년3월2일 채권최고액금120,000,000원'])
  expect(result[2]).toEqual([
    '1-1 1번근저당권이전 2025년1월1일',
    '1-2 1번근저당권변경 2025년2월1일 채권최고액금100원',
    cancel,
  ])
})

it.each([
  mortgage,
  '2 1번근저당권변경등기말소 2025년1월1일',
  '2 1번근저당권설정 2025년1월1일 채권최고액 금100원',
  '2 9번근저당권설정말소 2025년1월1일',
  '2 9번근저당권변경 2025년1월1일 채권최고액 금100원',
  '2 근저당권변경 2025년1월1일 채권최고액 금100원',
  '2 1번근저당권설정말소 2025년1월1일\n3 1번근저당권설정말소 2025년2월1일',
  '2 1번근저당권설정말소 2025년1월1일\n3 1번근저당권이전 2025년2월1일',
  '2 1번등기명의인표시변경 2025년1월1일 9번',
])('rejects duplicate ranks and contradictory references (%#)', (row) => {
  expect(() => registryPreview([page, mortgage, row])).toThrow('unsupported registry')
})

it('does not resolve a reference against another section', () => {
  expect(() => registryPreview([page, '2 1번소유권이전등기말소 2025년1월1일'])).toThrow(
    'unsupported registry',
  )
})
