// 원문 대신 #22에서 읽을 수 있는 등기 항목만 새 문서로 옮긴다.
// 알 수 없는 행을 조용히 버리면 권리나 채권이 없는 것으로 읽힐 수 있다.
const heading = /^[【〖[](표제부|갑구|을구)[】〗\]]/
const date = /\d{4}년\d{1,2}월\d{1,2}일/
const rank = /[1-9]\d{0,3}(?:-\d{1,3})?/
const entry = new RegExp('^(' + rank.source + ')\\s+(.+)$')
const reference = new RegExp('^(' + rank.source + ')번')
const purpose =
  /^(소유권(?:이전|보존)|등기명의인표시(?:변경|경정)?|근저당권(?:설정|변경|이전)|가압류|압류|가처분|신탁|(?:강제|임의)?경매개시결정|전세권설정|주택임차권)(?:등기)?(말소)?$/
const amount = /채권최고액(?:금)?(?:\d{1,3}(?:,\d{3})+|\d+)원/g
const title = /집합건물|전유부분|1동의건물|건물의표시|토지의표시|제?\d{1,3}층제?\d{1,5}호/g
const guard =
  /말소|가압류|압류|가처분|신탁|경매|근저당|채권|소유권|전세권|임차권|회복|경정|일부취소|등기목적|권리변경/
const invalid = (): never => {
  throw new Error('unsupported registry')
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
  const result = pages.map((text) => {
    if (!text.trim() || text.length > 100000) invalid()
    const output: string[] = []
    for (const line of text.split('\n')) {
      const compact = line.replace(/\s/g, '')
      if (!compact) continue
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
          output.push(...(extra.match(title) ?? []))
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
        const fields = compact.match(title) ?? []
        const received = date.exec(compact)?.[0]
        if (!fields.length && !received) invalid()
        output.push([row[1], received, ...fields].filter(Boolean).join(' '))
        continue
      }
      if (!row || !['갑구', '을구'].includes(section)) return invalid()
      const body = row[2]!.replace(/\s/g, '')
      const received = date.exec(body)
      if (!received) return invalid()
      const prefix = body.slice(0, received.index)
      const ref = reference.exec(prefix)
      const target = ref?.[1]
      const action = purpose.exec(prefix.slice(ref?.[0].length ?? 0))
      if (!action || records.has(row[1]!)) return invalid()
      const name = action[1]!
      const cancelled = Boolean(action[2])
      const suffix = body.slice(received.index + received[0].length)
      const sums = suffix.match(amount) ?? []
      const remainder = suffix.replace(amount, '')
      const debt = !cancelled && (name === '근저당권설정' || name === '근저당권변경')
      if (sums.length !== (debt ? 1 : 0) || guard.test(remainder) || /\d번/.test(remainder))
        invalid()
      // 금액 표시가 생략된 추가 금액이나 별도 순위를 지우고 한 건으로 보내지 않는다.
      if (debt && /[금원\d]|최고액/.test(remainder)) invalid()
      if (name.startsWith('근저당권') && section !== '을구') invalid()
      if (cancelled) {
        // #24는 말소 행 전체에서 대상을 찾는다. 접수일 뒤의 추가 대상을 지우지 않는다.
        if (suffix || !target || records.get(target) !== name) return invalid()
        records.set(target, null)
      } else if (name === '근저당권변경' || name === '근저당권이전') {
        if (!target || records.get(target) !== '근저당권설정') invalid()
        if (name === '근저당권이전' && suffix) invalid()
      } else if (target && (name === '근저당권설정' || !records.get(target))) {
        invalid()
      }
      records.set(row[1]!, cancelled ? null : name)
      // #24의 목적 형식에 맞춰 비말소 행의 끝에 붙은 '등기'만 뺀다.
      const label = cancelled ? prefix : (ref?.[0] ?? '') + name
      output.push([row[1], label, received[0], ...sums].join(' '))
    }
    if (!output.length || output.length > 100) invalid()
    return output
  })
  if (seen.size !== 3 || filled.size + empty.size !== 3) invalid()
  return result
}
