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
it('keeps the viewing date and joint collateral flag without copying time or address', () => {
  const source = page + '\n' + mortgage + ' 공동담보 가상주소\n열람일시: 2026년12월1일 13시05분23초'
  const lines = registryPreview([source])[0]!
  expect(lines[0]).toBe('열람일 2026년12월1일')
  expect(lines.at(-1)).toBe('1 근저당권설정 2024년3월2일 채권최고액금120,000,000원 공동담보')
  expect(lines.join('')).not.toMatch(/가상주소|13시|05분|23초/)
  expect(() => registryPreview([source + '\n열람일 2026년12월2일'])).toThrow()
  expect(() => registryPreview([source + '\n열람일 2026년2월30일'])).toThrow()
  expect(() => registryPreview([source + ' 소유자 OTHER'])).toThrow()
})

it('compares normalized viewing dates and preserves the same real receipt date', () => {
  const title = page.replace('2018년1월1일', '2018년01월01일')
  const rows = registryPreview([
    '열람일시: 2026년09월02일 10시23분\n' + title,
    mortgage.replace('3월2일', '03월02일') + '\n열람일 2026년9월2일',
  ]).flat()
  expect(rows.filter((line) => line.startsWith('열람일'))).toEqual(['열람일 2026년9월2일'])
  expect(rows).toContain('1 2018년1월1일 제3층제301호')
  expect(rows.at(-1)).toBe('1 근저당권설정 2024년3월2일 채권최고액금120,000,000원')
})

it('separates a title rank from a floor with no date or prefix', () => {
  const title = page.replace('2018년1월1일 제3층 제301호', '3층301호')
  expect(registryPreview([title, mortgage])[0]).toContain('1 제3층제301호')
})

it.each([
  '2018년2월31일 제3층 제301호',
  '2018년1월1일 제3층 제301호 제5층 제502호',
  '2018년1월1일 제3층 제301호 제3층 제302호',
  '2018년1월1일 제3층 제301호\n2 2019년5월14일 제5층 제301호',
  '2018년1월1일 제1234층 제301호',
  '2018년1월1일 지하 제3층 제301호',
])('rejects an invalid date or ambiguous unit in the title (%#)', (text) => {
  const title = page.replace('2018년1월1일 제3층 제301호', text)
  expect(() => registryPreview([title, mortgage])).toThrow('unsupported registry')
})

it('checks conflicting units in the heading and across pages', () => {
  const [header, records] = page.split('\n1 2018년1월1일 ')
  expect(() => registryPreview([header + ' 제5층 제502호', '1 ' + records, mortgage])).toThrow(
    'unsupported registry',
  )
  expect(registryPreview([header + ' 3층301호', '1 ' + records, mortgage])[0]).toContain(
    '제3층제301호',
  )
})

it('retains only the receipt day, amount and joint flag from explicit mortgage details', () => {
  const row =
    mortgage.replace('채권최고액', '제987654호 2024년3월1일 설정계약 채권최고액') +
    ' 근저당권자 합성은행 공동담보목록 제2024-123호'
  const change =
    '1-1 1번근저당권변경 2025년2월1일 제456호 2025년1월31일 변경계약 채권최고액 금80,000,000원'
  expect(registryPreview([page, row + '\n' + change])[1]).toEqual([
    '1 근저당권설정 2024년3월2일 채권최고액금120,000,000원 공동담보',
    '1-1 1번근저당권변경 2025년2월1일 채권최고액금80,000,000원',
  ])
})

it.each([
  '공동담보 없음',
  '공동담보 해제',
  '공동담보 아님',
  '공동담보 공동담보',
  '공동담보목록 제2024-123호 9번',
  '공동담보목록 제2024-123호 금100원',
  '공동담보목록 제2024-123',
  '제123호',
  '근저당권자변경',
  '근저당권자이전',
  '금백만원',
  '비공동담보목록 제2024-123호',
])('rejects ambiguous joint collateral and numbers in unknown positions (%#)', (text) => {
  expect(() => registryPreview([page, mortgage + ' ' + text])).toThrow('unsupported registry')
})

it.each([
  '제123호 제456호',
  '제1234번',
  '2024년2월30일 설정계약',
  '2024년3월1일 변경계약',
  '2024년3월1일',
  '2024년3월1일 설정계약 금100원',
])('rejects an unknown or invalid mortgage prefix (%#)', (text) => {
  const row = mortgage.replace('채권최고액', text + ' 채권최고액')
  expect(() => registryPreview([page, row])).toThrow('unsupported registry')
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

const provisional = '2 소유권이전청구권가등기 2025년3월1일'
const removed = '3 2번소유권이전청구권가등기말소 2025년4월1일'

function withProvisional(extra = '') {
  return page.replace('[을구]', provisional + extra + '\n[을구]')
}

it('keeps the provisional claim distinct from a sale without copying personal details', () => {
  const doc = withProvisional(' 제12345호 가등기권자 김가상 000101-0000000 주소 가상로')
  const lines = registryPreview([doc, mortgage])[0]!
  expect(lines.slice(-3)).toEqual(['1 소유권이전 2019년5월14일', provisional, '[을구]'])
  expect(lines.join('')).not.toMatch(/제12345호|김가상|000101|가상로/)
})

it.each([removed, '3 2번가등기말소 2025년4월1일'])(
  'keeps a matched provisional cancellation with its full purpose (%#)',
  (row) => {
    const lines = registryPreview([withProvisional('\n' + row), mortgage])[0]!
    expect(lines.slice(-3)).toEqual([provisional, removed, '[을구]'])
  },
)

it.each([
  '등기',
  ' 본등기',
  '\n3 1번가등기말소 2025년4월1일',
  '\n3 2번소유권이전등기말소 2025년4월1일',
  '\n' + removed + ' 1번',
  '\n' + removed + '\n4 2번가등기말소 2025년5월1일',
])('rejects ambiguous or inconsistent provisional records (%#)', (tail) => {
  expect(() => registryPreview([withProvisional(tail), mortgage])).toThrow('unsupported registry')
})

it('rejects a provisional claim in the wrong section or with an unknown purpose', () => {
  expect(() => registryPreview([page, provisional])).toThrow('unsupported registry')
  for (const purpose of ['소유권이전담보가등기', '가등기', '소유권이전청구권가등기등기']) {
    const doc = withProvisional().replace('소유권이전청구권가등기', purpose)
    expect(() => registryPreview([doc, mortgage])).toThrow('unsupported registry')
  }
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

const leased = '2 주택임차권 2025년2월1일'
const rental = '1-1 민간임대주택등기 2020년1월1일'
const debtor = '1-2 1번근저당권변경 2025년1월1일'
const note = '2-1 2번 등기는 건물만에 관한 것임 2025년2월3일 부기'

it('keeps private rental, debtor-only change, lease and building note without personal details', () => {
  const owner = page.replace('[을구]', rental + ' 임대사업자 SAMPLE\n[을구]')
  const records = [
    mortgage,
    '1-1 1번근저당권변경 2024년5월1일 채권최고액 금80,000,000원',
    debtor + ' 채무자 TESTMASK',
    '제123호 계약인수',
    leased + ' 2025년1월2일',
    '임차보증금 금70,000,000원 임차권자 TESTLEASE 주소 가상로 정보',
    note.replace('2025년', '\n열람20용25년'),
  ]
  const result = registryPreview([owner, records.join('\n')])
  expect(result[0]?.at(-2)).toBe(rental)
  expect(result[1]).toEqual([
    '1 근저당권설정 2024년3월2일 채권최고액금120,000,000원',
    '1-1 1번근저당권변경 2024년5월1일 채권최고액금80,000,000원',
    debtor + ' 채무자 계약인수',
    leased + ' 임차보증금금70,000,000원',
    '2-1 2번등기는건물만에관한것임 2025년2월3일 부기',
  ])
  expect(result.flat().join('')).not.toMatch(/제123호|TEST|SAMPLE|OTHER|가상로|열람/)
})

it.each(['임차보증금', '임대차보증금', '보증금'])(
  'preserves only %s and the receipt date',
  (label) => {
    const row = leased + ' 2024년1월1일 ' + label + ' 금 70,000,000원 증액 금500,000원'
    const cancel = '3 2번주택임차권등기말소 2025년3월1일'
    expect(registryPreview([page, row + '\n' + cancel])[1]).toEqual([
      leased + ' 임차보증금금70,000,000원',
      cancel,
    ])
  },
)

it('retains an explicitly identified unpaid balance from the deposit', () => {
  const row = leased + ' 임차보증금 금100원 (임차보증금 금1,000원 중 반환되지 아니한 금액)'
  expect(registryPreview([page, row])[1]).toEqual([leased + ' 임차보증금금100원'])
})

it.each([
  '',
  '보증금 미확인',
  '보증금 금0원',
  '임차보증금 금100,00원',
  '보증금 금100원 보증금 금200원',
  '보증금 금100원 (보증금 금50원 중 반환되지 아니한 금액)',
])('keeps a lease with ambiguous or missing deposit as unpriced (%#)', (details) => {
  expect(registryPreview([page, leased + ' ' + details])[1]).toEqual([leased])
})

it.each([
  '채무자 TESTMASK',
  '계약인수',
  '계약인수 채무자 채권최고액 금***원',
  '계약인수 채무자 최고액미상',
  '계약인수 채무자 증액 금100원',
  '계약인수 채무자 2번',
  '채무자 TEST 계약인수 아님',
  '계약인수 채무자 공동담보 해제',
  '계약인수 채무자 등기말소',
])('does not treat incomplete or ambiguous mortgage changes as debtor-only (%#)', (details) => {
  expect(() => registryPreview([page, mortgage, debtor + ' ' + details])).toThrow(
    'unsupported registry',
  )
})

it.each([
  '2 1번근저당권변경 2025년1월1일 계약인수 채무자',
  '2-1 1번근저당권변경 2025년1월1일 계약인수 채무자',
  '1-1 9번근저당권변경 2025년1월1일 계약인수 채무자',
  '2 민간임대주택등기 2025년1월1일',
  note,
  note.replace('2번', '1번'),
  leased + '\n' + note.replace('2월3일', '2월30일'),
  leased + '\n' + note + '말소',
  leased + '\n3 2번주택임차권등기말소 2025년3월1일\n' + note,
])('rejects an unknown, cancelled or mismatched target and wrong section (%#)', (row) => {
  expect(() => registryPreview([page, mortgage, row])).toThrow('unsupported registry')
})

it('uses the backend identifier guard for all retained numeric fields', () => {
  const syntheticId = '000101' + '0'.repeat(7)
  expect(() => registryPreview([page, leased + ' 보증금 금' + syntheticId + '원'])).toThrow(
    'unsupported registry',
  )
  expect(() => registryPreview([page, mortgage.replace('120,000,000', syntheticId)])).toThrow(
    'unsupported registry',
  )
  const commaSeparated = '1,001,010,000,000'
  expect(() => registryPreview([page, mortgage.replace('120,000,000', commaSeparated)])).toThrow(
    'unsupported registry',
  )
  const lease = leased + ' 임차보증금 금200원 임차권자 TESTLEASE ' + syntheticId
  expect(registryPreview([page, lease + '\n' + note])[1]).toEqual([
    leased + ' 임차보증금금200원',
    '2-1 2번등기는건물만에관한것임 2025년2월3일 부기',
  ])
})
