/** 숫자만 남긴다. 빈칸이면 null (0과 구분한다) */
export function parseWon(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '')
  if (digits === '') return null
  return Number(digits)
}

/** 100000000 → "100,000,000" */
export const formatNumber = (n: number) => n.toLocaleString('ko-KR')

/** 120000000 → "1억 2,000만원", 85000000 → "8,500만원", 3000 → "3,000원" */
export function readWon(n: number): string {
  if (n === 0) return '0원'
  const eok = Math.floor(n / 100_000_000)
  const man = Math.floor((n % 100_000_000) / 10_000)
  const won = n % 10_000
  if (eok === 0 && man === 0) return `${formatNumber(won)}원`
  const parts = [eok && `${formatNumber(eok)}억`, man && `${formatNumber(man)}만`].filter(Boolean)
  return `${parts.join(' ')}원`
}

/** "2026-12-20" 처럼 실제로 있는 날짜인지 */
export function isFullDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** "2026-12-18" → "12월 18일" */
export function monthDay(date: string): string {
  const [, m = '', d = ''] = date.split('-')
  return `${Number(m)}월 ${Number(d)}일`
}
