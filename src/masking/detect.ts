export type Box = { x: number; y: number; width: number; height: number }
export type Region = Box & {
  kind: 'id' | 'phone' | 'name' | 'address' | 'account' | 'signature' | 'seal' | 'manual'
}
export type Token = { text: string; box: Box }

// 항목명과 값 사이가 넓으면 첫 값까지만 연결한다. 다른 열의 숫자를 이어 붙이지 않는다.
const emptyField =
  /(?:성명(?:\(상호\))?|이름|예금주명?|대표자명?|주소|거주지|계좌(?:번호)?|통장번호|서명(?:또는(?:날인|인))?|날인|주민(?:등록)?번호|외국인등록번호|전화(?:번호)?|연락처|휴대(?:폰|전화))[:;|·]?$|(?:임대인|임차인|소유자|대리인|채무자)[:;|]$/
const misreadLabel = /^(?:성병|서병|주초)[:;]?$/

function spans(line: Token[]) {
  const result: { text: string; boxes: Box[] }[] = []
  for (const { text, box } of [...line].sort((a, b) => a.box.x - b.box.x)) {
    const { x, y, width, height } = box
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue
    const normalized = text.normalize('NFKC').replace(/[‐‑‒–—―−﹣ᅳ]/g, '-')
    if (!normalized.trim()) continue
    const tail = result.at(-1)
    const previous = tail?.boxes.at(-1)
    const gap = previous ? x - previous.x - previous.width : 0
    const separate = previous && gap > Math.min(0.08, 4 * Math.max(previous.height, height))
    if (
      !tail ||
      (separate && (gap > 0.32 || (!emptyField.test(tail.text) && !misreadLabel.test(tail.text))))
    ) {
      result.push({ text: '', boxes: [] })
    }
    const span = result.at(-1)!
    // PDF의 한 텍스트 조각에 여러 칸이 들어오면 글자 폭으로 각 칸의 경계를 추정한다.
    const weights = normalized.split('').map((c) => (/[가-힣]/.test(c) ? 1 : 0.55))
    const unit = width / weights.reduce((sum, weight) => sum + weight, 0)
    let left = x
    for (let i = 0; i < normalized.length; i++) {
      const c = normalized[i]!
      const w = unit * weights[i]!
      if (!/\s/.test(c)) {
        span.text += c
        span.boxes.push({ x: left, y, width: w, height })
      }
      left += w
    }
  }
  for (const cell of result) cell.text = restoreLabel(cell.text, cell.boxes)
  return result
}

function cover(boxes: Box[], kind: Region['kind']): Region {
  const top = Math.min(...boxes.map((b) => b.y))
  const bottom = Math.max(...boxes.map((b) => b.y + b.height))
  const h = bottom - top
  const dx = kind === 'signature' ? Math.min(h * 1.4, 0.035) : Math.min(h * 0.25, 0.012)
  const dy = kind === 'signature' ? Math.min(h * 0.6, 0.025) : Math.min(h * 0.15, 0.01)
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - dx)
  const y = Math.max(0, top - dy)
  const right = Math.max(...boxes.map((b) => b.x + b.width))
  return { kind, x, y, width: Math.min(1, right + dx) - x, height: Math.min(1, bottom + dy) - y }
}

// 숫자 칸에만 OCR 보정을 적용한다. 원문과 인덱스가 같아야 가릴 위치가 어긋나지 않는다.
function numbers(text: string) {
  return text
    .replace(/[oO○〇ᄋ]/g, '0')
    .replace(/[ilIL!ᅵ]/g, '1')
    .replace(/(?<=\d)\|(?=\d)/g, '1')
    .replace(/[sS]/g, '5')
    .replace(/B/g, '8')
    .replace(/[xX×●•#■∙]/g, '*')
}

// 뒷자리가 일부 가려진 전화번호를 주민번호로 중복 제안하지 않는다.
const phone =
  /(?:\+?82[-.]?(?:\(0\)|\(?0?)|\(?0)(?:1[016789]|2|3[123]|4[1-4]|5[1-5]|6[1-4]|70|50[2-8]?|80)\)?[-.]?[\d*]{3,4}[-.]?[\d*]{4}/
const id = /[\d*]{6}(?:[-.]?[\d*]{7}|-?\d?\*{2,6})/
const number = '(?:(?<phone>' + phone.source + ')|' + id.source + ')'
const numberPattern = new RegExp('(?<![\\d*])' + number + '(?![\\d*])', 'g')
const endsWithNumber = new RegExp('(?<![\\d*])' + number + '$')
const startsWithNumber = new RegExp('^' + number)
const account = /(?<![\d*])[\d*](?:-?[\d*]){8,15}(?![\d*])/
const amountLabel = /보증금|계약금|잔금|중도금|월세|차임|관리비|채권최고액/
const currency = /^(?:원|만원|억원|천원)/
const nameValue = /^[가-힣][가-힣*○O●X]{1,4}(?=$|[(),|/:·-])/
// 공백을 제거한 뒤에는 '임대인 인적 사항' 같은 제목도 짧은 이름처럼 보인다.
const heading =
  /^(?:인적(?:사항|정보)?|기본(?:사항|정보)|확인(?:사항)?|정보|구분|비고|계약(?:조건|내용|당사자)?|동의|(?:지급|별도|추가)약정)$/
const labels =
  /주민(?:등록)?번호|외국인등록번호|전화(?:번호)?|연락처|휴대(?:폰|전화)|TEL|성명(?:\(상호\))?|이름|예금주명?|대표자명?|임대인|임차인|소유자|대리인|채무자|주소|거주지|계좌(?:번호)?|통장번호|서명(?:또는(?:날인|인))?|날인|\(인\)|소재지|목적물|보증금|계약금|잔금|중도금|월세|차임|관리비|계약일|계약기간|특약|채권최고액/gi

// 한 번호 안의 공백은 무시하되, 양쪽에 번호가 하나씩 완성되는 공백은 칸 경계로 본다.
function* numberMatches(digits: string, boxes: Box[], start: number) {
  let from = 0
  for (let i = 1; i <= digits.length; i++) {
    if (i < digits.length) {
      const left = boxes[start + i - 1]!
      const right = boxes[start + i]!
      if (right.x - left.x - left.width < Math.min(left.width, right.width) / 2) continue
      if (!endsWithNumber.test(digits.slice(from, i)) || !startsWithNumber.test(digits.slice(i)))
        continue
    }
    for (const match of digits.slice(from, i).matchAll(numberPattern)) {
      yield { match, pos: start + from + match.index }
    }
    from = i
  }
}

// 스캔에서 잘못 읽은 두 글자 항목명은 구분자와 별도 값 칸이 모두 있을 때만 보정한다.
// 글자 수를 유지해 가릴 위치가 바뀌지 않게 한다.
function restoreLabel(text: string, boxes: Box[]) {
  const label = text.slice(0, 3)
  if (label.length !== 3 || !misreadLabel.test(label)) return text
  const separator = boxes[2]!
  const first = boxes[3]
  if (!first || first.x - separator.x - separator.width < 2 * first.height) return text
  const value = text.slice(3)
  if (label.startsWith('주초')) {
    return fitsField(value, 'address') ? '주소' + text.slice(2) : text
  }
  return fitsField(value, 'name') ? text[0] + '명' + text.slice(2) : text
}

function detect(text: string, boxes: Box[], regions: Region[]) {
  function add(kind: Region['kind'], start: number, end: number) {
    if (start >= end) return
    const region = cover(boxes.slice(start, end), kind)
    if (region.width > 0 && region.height > 0) regions.push(region)
  }
  // 이름·주소·계좌는 같은 행의 다음 항목 전까지만 검사한다.
  const fields = [{ index: 0, 0: '' }, ...text.matchAll(labels)]
  fields.forEach((field, i) => {
    const label = field[0]
    const end = fields[i + 1]?.index ?? text.length
    let start = field.index + label.length
    // 스캔본에서는 항목명 뒤의 콜론을 세미콜론으로 읽을 수 있다.
    while (start < end && /[:;|·)]/.test(text[start]!)) start++
    const value = text.slice(start, end)
    const digits = numbers(value)
    if (/계좌|통장번호/.test(label)) {
      const match = account.exec(digits)
      if (match && !currency.test(value.slice(match.index + match[0].length))) {
        add('account', start + match.index, start + match.index + match[0].length)
        return
      }
    }
    let stop = end
    // 스캔본에서 '계좌번호' 글자를 잘못 읽어도, 독립된 긴 숫자 세 묶음은 후보로 남긴다.
    // 전화번호와 날짜, 금액은 이 규칙으로 덮지 않는다.
    if (
      !amountLabel.test(label) &&
      !/주민|외국인/.test(label) &&
      /^\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,4})?$/.test(digits) &&
      digits.replaceAll('-', '').length >= 10 &&
      digits.replaceAll('-', '').length <= 16 &&
      !phone.test(digits)
    ) {
      add('account', start, end)
      return
    }
    for (const { match, pos } of numberMatches(digits, boxes, start)) {
      const kind = match.groups?.phone ? 'phone' : 'id'
      const after = pos + match[0].length
      if (currency.test(text.slice(after))) continue
      if (amountLabel.test(label) && !/[-.*]/.test(match[0])) continue
      if (kind === 'id' && !/[-.*]/.test(match[0]) && !/주민|외국인/.test(label)) {
        // 구분자 없는 13자리 금액이나 관리번호를 주민번호로 읽지 않는다.
        if (!/^\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])/.test(match[0])) continue
      }
      add(kind, pos, after)
      stop = Math.min(stop, pos)
    }
    if (/주민|외국인/.test(label) && stop === end) {
      const partial = /^[\d*]{6}(?:-?[\d*]{0,7})?(?![\d*])/.exec(digits)
      if (partial) add('id', start, start + partial[0].length)
    }
    const personal = text.slice(start, stop)
    if (/성명|이름|예금주|대표자|임대인|임차인|소유자|대리인|채무자/.test(label)) {
      const name = nameValue.exec(personal)
      const role = /임대인|임차인|소유자|대리인|채무자/.test(label)
      if (
        name &&
        !heading.test(name[0]) &&
        !(role && /^(?:은|는|에게|의|및|과|와|이하)/.test(name[0]))
      )
        add('name', start, start + name[0].length)
    }
    if (label === '주소' || label === '거주지') {
      const property = /(?:부동산|목적물|건물|물건|주택|계약|임대차|대상|소재지)의?$/.test(
        text.slice(0, field.index),
      )
      if (!property && personal.length <= 64 && /[가-힣].*\d/.test(personal))
        add('address', start, stop)
    }
    // 빈 서명란의 글자는 가리지 않는다. 손글씨·도장은 별도로 잉크 영역을 찾는다.
    if (/서명|날인|\(인\)/.test(label) && personal && !heading.test(personal)) {
      const explicit = text[start - 1] === ':' || text[start - 1] === ';'
      if (
        personal.length <= (explicit ? 20 : 5) &&
        !/^\d[\d,.]*[천만억]?원/.test(personal) &&
        /[가-힣A-Za-z0-9]/.test(personal) &&
        (explicit || !/^(?:한다|하는|하여|하고|을|후|해|또는)/.test(personal))
      )
        add('signature', start, stop)
    }
  })
}

// '성명 | 임대인 값 | 임차인 값'처럼 한 항목을 여러 열이 공유할 때도 칸별로 가린다.
// 항목명과 첫 값이 멀리 떨어진 표에 한정하고, 다른 종류의 값이 나오면 종료한다.
function sharedField(cells: ReturnType<typeof spans>): 'name' | 'address' | undefined {
  const first = cells[0]
  if (!first || cells.length < 2) return
  const match = /^(성명|이름|주소|거주지)[:;|·]?/.exec(first.text)
  if (!match) return
  const labelEnd = first.boxes[match[0].length - 1]!
  const value = first.boxes[match[0].length]
  if (!value || value.x - labelEnd.x - labelEnd.width < 2 * labelEnd.height) return
  return /주소|거주지/.test(match[0]) ? 'address' : 'name'
}

function fitsField(text: string, kind: 'name' | 'address') {
  if (text.search(labels) !== -1) return false
  if (kind === 'name') return nameValue.exec(text)?.[0] === text && !heading.test(text)
  return /^[가-힣][가-힣\d]*(?:로|길|동|리|가)\d[가-힣\d-]*$/.test(text)
}

export function detectRegions(lines: Token[][]): Region[] {
  const regions: Region[] = []
  for (const line of lines) {
    const row: Region[] = []
    const cells = spans(line)
    let shared = sharedField(cells)
    for (const [i, { text, boxes }] of cells.entries()) {
      // '확인 표시' 옆의 검은 손글씨는 OCR이 짧은 숫자나 영문으로 읽기도 한다.
      // 같은 줄의 별도 칸에서 문자 수에 비해 획이 넓은 경우만 서명 후보로 제안한다.
      const previous = cells[i - 1]
      if (previous && /^확인표시[:;]?$/.test(previous.text) && /^[A-Za-z0-9]{1,4}$/.test(text)) {
        const label = previous.boxes.at(-1)!
        const first = boxes[0]!
        const last = boxes.at(-1)!
        const h = Math.max(first.height, label.height)
        const gap = first.x - label.x - label.width
        const width = last.x + last.width - first.x
        if (gap <= 0.32 && Math.abs(first.y - label.y) <= h && width > 1.6 * h * text.length) {
          row.push(cover(boxes, 'signature'))
          continue
        }
      }
      if (i > 0 && shared) {
        if (row.length === i && row[0]?.kind === shared && fitsField(text, shared)) {
          row.push(cover(boxes, shared))
          continue
        }
        shared = undefined
      }
      detect(text, boxes, row)
    }
    regions.push(...row.sort((a, b) => a.x - b.x))
  }
  return regions
}

// 서명란의 항목명이나 인쇄된 이름이 OCR에서 빠져도, 바로 위 개인정보 두 칸과
// 같은 열·줄 간격에 펜 자국이 있으면 자국 왼쪽의 이름 칸을 별도로 가린다.
export function signatureCells(ink: Region[], regions: Region[], tokens: Token[]): Region[] {
  const center = (r: Box) => r.y + r.height / 2
  const fields = regions
    .filter((r) => ['name', 'id', 'phone', 'address', 'account'].includes(r.kind))
    .sort((a, b) => center(b) - center(a))
  const cells: Region[] = []
  for (const pen of ink) {
    if (pen.kind !== 'signature') continue
    const above = fields.filter(
      (r) => r.y + r.height < pen.y && pen.x - r.x >= 0.04 && pen.x - r.x <= 0.25,
    )
    const last = above[0]
    if (!last) continue
    const prev = above.find((r) => Math.abs(r.x - last.x) < 0.015 && r.y + r.height < last.y)
    if (!prev) continue
    const gap = center(last) - center(prev)
    const row = center(last) + gap
    if (gap > 0.15 || Math.abs(center(pen) - row) > gap * 0.4) continue
    const x = Math.max(0, Math.min(last.x, prev.x) - 0.01)
    const y = Math.max(last.y + last.height, row - gap * 0.4)
    const bottom = Math.min(1, row + gap * 0.4)
    // 금액이나 다른 항목이 있는 칸까지 넓히지 않는다.
    const text = tokens
      .filter(
        ({ box }) =>
          center(box) > y && center(box) < bottom && box.x < pen.x && box.x + box.width > x,
      )
      .map((t) => t.text)
      .join('')
      .normalize('NFKC')
    if (/[0-9₩]|[만억천]원/.test(text) || text.search(labels) !== -1) continue
    cells.push({ kind: 'signature', x, y, width: pen.x - x, height: bottom - y })
  }
  return cells
}
