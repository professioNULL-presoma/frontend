export type AddressInput = { base: string; dong: string; ho: string }
type Errors = Partial<Record<keyof AddressInput, string>>

// 실제 주소 확인은 서버에서 한다. 기본 주소에 이미 쓴 동·호를 중복 전송하지 않는다.
const basePattern =
  /^((?:[가-힣]+ ){0,5}?)(?:[가-힣0-9A-Za-z·.]+[로길]|[가-힣]+[동리읍면]|[가-힣]+(?: ?\d+)?가) (?:산 ?)?\d{1,5}(?:-\d{1,5})?(?:번지)?(?: *\((?:[가-힣0-9 ]+[동리가] *, *)?[가-힣A-Za-z0-9][가-힣A-Za-z .·0-9-]*\))?$/u

// AI 주소 파서와 동일한 시·도 약칭만 허용해 붙여넣은 메모가 주소 앞에 섞이지 않게 한다.
const province = /^(?:경기|강원|충북|충남|전북|전남|경북|경남|제주|[가-힣]+도)$/u
const metro = /^(?:서울|부산|대구|인천|광주|대전|울산|세종)$/u
const cities = new Set(
  `
  수원 성남 의정부 안양 부천 광명 평택 동두천 안산 고양 과천 구리 남양주 오산 시흥 군포 의왕 하남
  용인 파주 이천 안성 김포 화성 광주 양주 포천 여주 춘천 원주 강릉 동해 태백 속초 삼척 청주 충주 제천
  천안 공주 보령 아산 서산 논산 계룡 당진 전주 군산 익산 정읍 남원 김제 목포 여수 순천 나주 광양
  포항 경주 김천 안동 구미 영주 영천 상주 문경 경산 창원 진주 통영 사천 김해 밀양 거제 양산 제주 서귀포
`
    .trim()
    .split(/\s+/u),
)

function isRegion(word: string, index: number, regions: string[]) {
  if (/^[가-힣]+[시도군구읍면]$/u.test(word)) return true
  if (index === 0) return province.test(word) || metro.test(word) || cities.has(word)
  return index === 1 && province.test(regions[0]!) && cities.has(word)
}

export function validateAddress(input: AddressInput) {
  const errors: Errors = {}
  const line = input.base.trim().replace(/\s+/gu, ' ')
  const lot = line.match(
    /\[ *(?:[가-힣]+[동리]|[가-힣]+(?: ?\d+)?가) (?:산 ?)?[1-9]\d{0,3}(?:-[1-9]\d{0,3})?(?:번지)? *\]$/u,
  )?.[0]
  const base = lot ? line.slice(0, -lot.length).trim() : line
  const dong = input.dong
    .trim()
    .replace(/^제\s*/u, '')
    .replace(/\s*동$/u, '')
  const ho = input.ho
    .trim()
    .replace(/^제\s*/u, '')
    .replace(/\s*호$/u, '')

  // 명세 예시 '테스트로 102, 샘플빌 301호'에서 도로명과 건물명을 함께 보존한다.
  // 층이나 동·호가 섞인 접미사는 건물명으로 해석하지 않는다.
  const building = base.length <= 200 ? /, *([가-힣A-Za-z][가-힣A-Za-z0-9.·-]*)$/u.exec(base) : null
  const street = building ? base.slice(0, building.index) : base
  const parts = street.length <= 200 ? basePattern.exec(street) : null
  const regions = parts?.[1]?.trim().split(' ').filter(Boolean) ?? []
  if (
    !parts ||
    (building &&
      (street.endsWith(')') ||
        /^(?:제?[A-Za-z])$|[동호층.-]$|지하|반지층|옥탑/u.test(building[1]!))) ||
    !regions.every(isRegion) ||
    new Set(regions).size !== regions.length ||
    /^(?:광주|광주시) (?!동구 |서구 |남구 |북구 |광산구 )/u.test(base) ||
    /[0-9A-Za-z]\s*[동호층]|^(?:제)?[가-힣]동 \d/u.test(base)
  ) {
    errors.base = /(?:동|호)\s*$/u.test(base)
      ? '동·호는 기본 주소에서 지우고 아래 칸에 나눠 적어 주세요.'
      : '도로명과 건물번호 또는 지번을 입력해 주세요.'
  }
  if (
    input.dong.trim() &&
    (!/^(?:\d{1,5}|[A-Za-z가-힣])$/u.test(dong) || /^0+$|^[제동호층]$/u.test(dong))
  ) {
    errors.dong = '동은 숫자 1~5자리 또는 한 글자로 입력해 주세요.'
  }
  if (input.ho.trim() && (!/^\d{1,5}$/.test(ho) || /^0+$/.test(ho))) {
    errors.ho = '호수를 숫자 1~5자리로 입력해 주세요.'
  } else if (dong && !ho) {
    errors.ho = '동을 입력했다면 호수도 입력해 주세요.'
  } else if (building && !ho) {
    errors.ho = '호수를 입력하거나 기본 주소에서 쉼표 뒤 건물명을 지워 주세요.'
  }
  const address = [base, dong && dong + '동', ho && ho + '호', lot].filter(Boolean).join(' ')
  if (address.length > 200) errors.base = '동·호를 포함해 200자까지 입력할 수 있어요.'
  return { errors, address: Object.keys(errors).length ? null : address }
}

// 실패한 요청의 한 줄 주소에서 단위가 명시된 동·호만 다시 꺼낸다.
export function restoreAddress(line = ''): AddressInput {
  const original = { base: line, dong: '', ho: '' }
  if (line.length > 200) return original
  const parts =
    /^(.+?) (?:(?:제 *)?(\d{1,5}|[A-Za-z가-힣]) *동 *)?(?:제 *)?(\d{1,5}) *호( \[[^\]]+\])?$/u.exec(
      line.trim().replace(/\s+/gu, ' '),
    )
  if (!parts) return original
  const value = { base: parts[1]! + (parts[4] ?? ''), dong: parts[2] ?? '', ho: parts[3]! }
  return validateAddress(value).address ? value : original
}
