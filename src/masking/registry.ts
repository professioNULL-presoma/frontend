// AI의 텍스트 등기부 파서가 읽는 항목만 새 문서로 옮긴다.
// 알 수 없는 행을 조용히 버리면 권리나 채권이 없는 것으로 읽힐 수 있다.
const heading = /^[【〖[](표제부|갑구|을구)[】〗\]]/
const date = /\d{4}년\d{1,2}월\d{1,2}일/
const rank = /[1-9]\d{0,3}(?:-\d{1,3})?/
const entry = new RegExp('^(' + rank.source + ')\\s+(.+)$')
const reference = new RegExp('^(' + rank.source + ')번')
const purpose =
  /^(민간임대주택등기|소유권이전청구권가등기|소유권(?:이전|보존)|등기명의인표시(?:변경|경정)?|근저당권(?:설정|변경|이전)|가압류|압류|가처분|신탁|(?:강제|임의)?경매개시결정|전세권설정|주택임차권)(?:등기)?(말소)?$/
const amount = /채권최고액(?:금)?(?:\d{1,3}(?:,\d{3})+|\d+)원/g
const buildingNote =
  /^([1-9]\d{0,3})번등기는건물만에관한것임(?:열람(\d{2})용(\d{2})|(\d{4}))(년\d{1,2}월\d{1,2}일)부기$/
const deposit = /(?:임대차|임차)?보증금(?:금)?(\d{1,3}(?:,\d{3})+|\d+)원/g
const residentId = /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\p{Pd}−]?\d{7}(?!\d)/u
const title =
  /집합건물|전유부분|1동의건물|건물의표시|토지의표시|(?<!\d)제?(\d{1,3})층제?(\d{1,5})호/g
const guard =
  /말소|가압류|압류|가처분|신탁|경매|근저당|채권|소유권|전세권|임차권|회복|경정|일부취소|등기목적|권리변경/
const invalid = (): never => {
  throw new Error('unsupported registry')
}

function checkedDate(raw: string) {
  const [year, month, day] = raw.split(/[년월일]/).map(Number)
  const value = new Date(Date.UTC(year!, month! - 1, day))
  if (
    value.getUTCFullYear() !== year ||
    value.getUTCMonth() + 1 !== month ||
    value.getUTCDate() !== day
  )
    invalid()
  return raw.slice(0, 4) + '년' + month + '월' + day + '일'
}

// 표의 다음 줄로 넘어간 원인·금액·부기만 묶는다. 알 수 없는 행은 계속 거절한다.
function registryLines(text: string) {
  const lines: string[] = []
  for (const line of text.split('\n')) {
    const compact = line.replace(/\s/g, '')
    if (!compact) continue
    const previous = lines.at(-1)
    if (
      previous &&
      !entry.test(line.trim()) &&
      /^(?:제\d+호|계약인수|채무자|(?:임대차|임차)?보증금|(?:열람\d{2}용\d{2}|\d{4})년\d{1,2}월\d{1,2}일부기$)/.test(
        compact,
      ) &&
      /근저당권변경|주택임차권|등기는건물만에관한것임/.test(previous.replace(/\s/g, ''))
    ) {
      lines[lines.length - 1] += compact
    } else lines.push(line)
  }
  return lines
}

// 접수일과 채권최고액 사이에서만 접수번호·계약일을 구분한다.
// 공동담보목록 번호와 인적 사항은 유효한 형식인지 확인한 뒤 모두 버린다.
function mortgageFacts(suffix: string, name: string, sum: string) {
  if (residentId.test(sum.replace(/,/g, ''))) invalid()
  const offset = suffix.indexOf(sum)
  const before = /^(?:제[1-9]\d{0,8}호)?(?:(\d{4}년\d{1,2}월\d{1,2}일)(설정계약|변경계약))?$/.exec(
    suffix.slice(0, offset),
  )
  if (!before) return invalid()
  if (before[1]) {
    checkedDate(before[1])
    if (before[2] !== (name === '근저당권설정' ? '설정계약' : '변경계약')) invalid()
  }
  const [parties = '', joint, extra] = suffix.slice(offset + sum.length).split('공동담보')
  if (
    extra !== undefined ||
    !/^(?:채무자[가-힣A-Za-z]{1,50})?(?:근저당권자[가-힣A-Za-z]{1,50})?$/.test(parties)
  )
    invalid()
  const rest = parties.replace('근저당권자', '') + (joint ?? '')
  if (
    guard.test(rest) ||
    /최고액|[금원]|증액|감액|변경|이전|해지|해제|취소|제외|없|아님|아니|부인/.test(rest) ||
    (joint !== undefined && /(?:비|미|아닌)$/.test(parties))
  )
    invalid()
  if (joint === undefined) return [sum]
  if (joint && !/^(?:목록제(?:\d{4}-)?[1-9]\d{0,8}호|[가-힣A-Za-z]{0,20}주소)$/.test(joint))
    invalid()
  return [sum, '공동담보']
}

function leaseFacts(suffix: string) {
  const values = Array.from(suffix.matchAll(deposit))
  const labels = suffix.match(/보증금/g)?.length ?? 0
  // 금액을 판독할 수 없어도 임차권 자체는 남긴다. 중복 표기는 추정하지 않는다.
  if (values.length !== labels || !values.length) return []
  const first = values[0]!
  const digits = first[1]!.replace(/,/g, '')
  if (residentId.test(digits)) invalid()
  if (labels === 2) {
    const second = values[1]!
    const detail = first[0] + '(' + second[0] + '중반환되지아니한금액)'
    if (
      !suffix.startsWith(detail, first.index) ||
      BigInt(digits) > BigInt(second[1]!.replace(/,/g, ''))
    )
      return []
  } else if (labels !== 1) return []
  return BigInt(digits) > 0n ? ['임차보증금금' + first[1] + '원'] : []
}

export function registryPreview(pages: string[]): string[][] {
  let section = ''
  const seen = new Set<string>()
  const filled = new Set<string>()
  const empty = new Set<string>()
  // 순위는 구역별로 관리한다. 말소된 순위는 다시 사용하거나 참조하지 못한다.
  const records = new Map<string, string | null>()
  function noEntries() {
    if (!['갑구', '을구'].includes(section) || filled.has(section) || empty.has(section)) invalid()
    empty.add(section)
  }
  // AI는 표제부에서 첫 층·호만 읽는다. 다른 호실이 섞였으면 선택하지 않는다.
  let unit: string | undefined
  function titleFields(text: string) {
    const fields: string[] = []
    for (const match of text.matchAll(title)) {
      if (!match[1]) {
        fields.push(match[0])
        continue
      }
      // 순위번호와 층 숫자가 붙지 않도록 '제'를 명시한다.
      const value = '제' + Number(match[1]) + '층제' + match[2] + '호'
      if (unit && unit !== value) invalid()
      unit = value
      fields.push(value)
    }
    if (/(?:지하|[-−])제?\d{1,3}층/.test(text) || /\d층|\d호/.test(text.replace(title, '')))
      invalid()
    return fields
  }
  let viewed: string | undefined
  const result = pages.map((text) => {
    if (!text.trim() || text.length > 100000) invalid()
    const output: string[] = []
    for (const line of registryLines(text)) {
      const compact = line.replace(/\s/g, '')
      if (!compact) continue
      // 별도 열람일 행의 날짜만 전달한다. 시각과 다른 메타데이터는 복사하지 않는다.
      const view =
        /^열람일(?:시|자)?[:：]?(\d{4}년\d{1,2}월\d{1,2}일)(?:(?:[01]?\d|2[0-3])시[0-5]?\d분(?:[0-5]?\d초)?)?$/.exec(
          compact,
        )
      if (view) {
        const day = checkedDate(view[1]!)
        if (viewed && viewed !== day) invalid()
        viewed = day
        continue
      }
      const head = heading.exec(compact)
      if (head) {
        section = head[1]!
        if (seen.has(section)) invalid()
        seen.add(section)
        records.clear()
        const extra = compact.slice(head[0].length)
        output.push('[' + section + ']')
        if (section === '표제부') {
          if (guard.test(extra)) invalid()
          output.push(...titleFields(extra))
        } else if (extra === '기록사항없음') {
          noEntries()
          output.push(extra)
        } else if (extra && !/^\(?(?:소유권에관한사항|소유권이외의권리에관한사항)\)?$/.test(extra))
          invalid()
        continue
      }
      if (compact.startsWith('등기사항전부증명서') && !guard.test(compact)) {
        output.push('등기사항전부증명서')
        continue
      }
      if (compact === '이하여백') {
        output.push(compact)
        section = ''
        continue
      }
      if (/^순위번호등기목적접수(?:등기원인)?권리자및기타사항$/.test(compact)) continue
      if (/^[-－]*기록사항없음[-－]*$/.test(compact) && section) {
        noEntries()
        output.push('기록사항없음')
        continue
      }
      const row = entry.exec(line.trim())
      if (empty.has(section)) invalid()
      filled.add(section)
      if (section === '표제부' && row && !guard.test(compact)) {
        const description = row[2]!.replace(/\s/g, '')
        const fields = titleFields(description)
        const days = description.match(new RegExp(date, 'g')) ?? []
        if (days.length > 1) invalid()
        const received = days[0] && checkedDate(days[0])
        if (!fields.length && !received) invalid()
        output.push([row[1], received, ...fields].filter(Boolean).join(' '))
        continue
      }
      if (!row || !['갑구', '을구'].includes(section)) return invalid()
      const body = row[2]!.replace(/\s/g, '')
      const id = row[1]!
      if (records.has(id)) invalid()
      const note = buildingNote.exec(body)
      if (note) {
        const target = note[1]!
        if (section !== '을구' || !id.startsWith(target + '-') || !records.get(target)) invalid()
        const day = checkedDate((note[4] ?? note[2]! + note[3]!) + note[5])
        records.set(id, '건물 한정 부기')
        output.push([id, target + '번등기는건물만에관한것임', day, '부기'].join(' '))
        continue
      }
      const received = date.exec(body)
      if (!received) return invalid()
      const receivedOn = checkedDate(received[0])
      const prefix = body.slice(0, received.index)
      const ref = reference.exec(prefix)
      const target = ref?.[1]
      // 축약된 말소 목적은 아래에서 원래 순위와 전체 목적이 일치할 때만 허용한다.
      const raw = prefix.slice(ref?.[0].length ?? 0)
      const canonical = raw === '가등기말소' ? '소유권이전청구권가등기말소' : raw
      const action = purpose.exec(canonical)
      if (!action) return invalid()
      const name = action[1]!
      const cancelled = Boolean(action[2])
      const suffix = body.slice(received.index + received[0].length)
      if (
        (name === '민간임대주택등기' || name === '소유권이전청구권가등기') &&
        (section !== '갑구' || prefix.includes('등기등기'))
      )
        invalid()
      if (name === '소유권이전청구권가등기' && /본등기|가등기(?!권자)|^등기/.test(suffix)) invalid()
      if ((name.startsWith('근저당권') || name === '주택임차권') && section !== '을구') invalid()
      const sums = suffix.match(amount) ?? []
      const lease = !cancelled && name === '주택임차권'
      const debt = !cancelled && (name === '근저당권설정' || name === '근저당권변경')
      const debtorOnly =
        !cancelled &&
        name === '근저당권변경' &&
        !sums.length &&
        !!target &&
        id.startsWith(target + '-') &&
        suffix.includes('계약인수') &&
        suffix.includes('채무자')
      if (sums.length !== (debt && !debtorOnly ? 1 : 0)) invalid()
      const remainder = lease ? suffix.replaceAll('임차권자', '') : suffix
      if ((!debt || debtorOnly) && (guard.test(remainder) || /\d번/.test(remainder))) invalid()
      // 채무자만 바뀐 경우에는 원래 금액을 유지한다. 불완전한 금액 변경은 보류한다.
      if (
        debtorOnly &&
        /최고|금액|보증금|[금\d*]원|금[\d*]|증액|감액|공동담보|해지|해제|취소|없|아님|아니/.test(
          remainder,
        )
      )
        invalid()
      if (cancelled) {
        // AI는 말소 행 전체에서 대상을 찾는다. 접수일 뒤의 추가 대상을 지우지 않는다.
        if (suffix || !target || records.get(target) !== name) return invalid()
        records.set(target, null)
      } else if (name === '근저당권변경' || name === '근저당권이전') {
        if (!target || records.get(target) !== '근저당권설정') invalid()
        if (name === '근저당권이전' && suffix) invalid()
      } else if (target && (name === '근저당권설정' || !records.get(target))) {
        invalid()
      }
      records.set(id, cancelled ? null : name)
      const label = (ref?.[0] ?? '') + (cancelled ? canonical : name)
      let facts: string[] = []
      if (lease) facts = leaseFacts(suffix)
      else if (debtorOnly) facts = ['채무자', '계약인수']
      else if (debt) facts = mortgageFacts(suffix, name, sums[0]!)
      output.push([id, label, receivedOn, ...facts].join(' '))
    }
    if (!output.length || output.length > 100) invalid()
    // 백엔드가 PDF 텍스트를 검사하는 방식대로 줄 사이 공백까지 제거한 결과도 대조한다.
    if (
      residentId.test(
        output
          .join('')
          .normalize('NFKC')
          .replace(/[\s\p{Z}\p{Cf}]/gu, ''),
      )
    )
      invalid()
    return output
  })
  if (seen.size !== 3 || filled.size + empty.size !== 3) invalid()
  if (viewed) {
    if (result[0]!.length >= 100) invalid()
    result[0]!.unshift('열람일 ' + viewed)
  }
  return result
}
