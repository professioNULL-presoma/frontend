/** 입력 전체가 원 단위 정수일 때만 변환한다. 빈칸과 형식 오류는 호출부에서 구별한다. */
export function parseWon(text: string): number | null {
  const value = text.trim()
  if (!/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value)) return null
  const won = Number(value.replaceAll(',', ''))
  return Number.isSafeInteger(won) ? won : null
}

/** 100000000 → "100,000,000" */
export const formatNumber = (n: number) => n.toLocaleString('ko-KR')

/** 120000000 → "1억 2,000만원", 85000000 → "8,500만원", 3000 → "3,000원" */
export function readWon(n: number): string {
  if (n === 0) return '0원'
  const eok = Math.floor(n / 100_000_000)
  const man = Math.floor((n % 100_000_000) / 10_000)
  const won = n % 10_000
  const parts = [
    eok && `${formatNumber(eok)}억`,
    man && `${formatNumber(man)}만`,
    won && formatNumber(won),
  ].filter(Boolean)
  return `${parts.join(' ')}원`
}

/** "2026-12-20" 처럼 실제로 있는 날짜인지 */
export function isFullDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (y === 0) return false
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** "2026-12-18" → "12월 18일" */
export function monthDay(date: string): string {
  const [, m = '', d = ''] = date.split('-')
  return `${Number(m)}월 ${Number(d)}일`
}
