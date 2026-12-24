import type { CheckItem, ItemId, UserCheckKey } from '../api/checks'
import { formatNumber, readWon } from '../lib/money'

/**
 * 체크리스트 항목 이름·묶음·값 표시 (docs/design-harness.md 5-4, harness docs/check.md v0.3).
 * 화면 문구는 "공공기관 기준 통과 / 미통과 / 확인 못 함"으로만 말한다.
 */
export const ITEM_LABEL: Record<ItemId, string> = {
  jeonse_ratio: '전세가율',
  guarantee_insurance: '전세보증보험 가입',
  senior_debt_ratio: '선순위 채권 비율',
  prior_mortgage: '앞선 담보',
  title_restriction: '권리 제한 등기',
  recent_transfer: '최근 소유권 이전',
  illegal_building: '위반건축물',
  contract_party: '계약 상대방과 등기부 소유자 일치',
  deposit_account: '보증금 입금 계좌 명의',
  tax_arrears: '임대인 세금 체납',
  landlord_hug_list: 'HUG 임대인 보증사고 이력',
  priority_repayment: '소액임차인 최우선변제',
  balance_day_registry: '잔금 전 등기 변동',
}

export const GROUPS: { title: string; sub: string; ids: ItemId[] }[] = [
  {
    title: '보증금이 시세보다 높지 않은지',
    sub: '실거래가·공시가격과 비교해요',
    ids: ['jeonse_ratio', 'guarantee_insurance', 'senior_debt_ratio'],
  },
  {
    title: '앞선 빚·권리 제한이 없는지',
    sub: '등기부로 확인해요',
    ids: ['prior_mortgage', 'title_restriction', 'recent_transfer'],
  },
  {
    title: '건물이 위반건축물은 아닌지',
    sub: '건축물대장으로 확인해요',
    ids: ['illegal_building'],
  },
  {
    title: '직접 확인한 것',
    sub: '입력에서 고른 답이에요',
    ids: ['contract_party', 'deposit_account', 'tax_arrears', 'landlord_hug_list'],
  },
]

/** 점수에서 빠지는 안내 항목. 통과·미통과 배지를 달지 않는다 */
export const INFO_IDS: ItemId[] = ['priority_repayment', 'balance_day_registry']

export const REGISTRY_IDS = new Set<ItemId>([
  'prior_mortgage',
  'title_restriction',
  'recent_transfer',
])

/** 사용자 체크를 확인하지 않았을 때 알려 줄 확인 방법 */
const HOW_TO_CHECK: Record<UserCheckKey, string> = {
  contract_party: '계약할 때 신분증과 등기부의 소유자를 비교해 보세요.',
  deposit_account: '보증금을 보낼 계좌가 소유자 명의인지 확인해 보세요.',
  tax_arrears: '집주인에게 납세증명서를 요청해 보세요.',
  landlord_hug_list: 'HUG 안심전세포털에서 조회해 보세요.',
}

const percent = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 2 })
const won = (amount: number) => `${formatNumber(amount)}원`

/** 실제 비교는 엔진이 한다. 반올림으로 기준과 같아 보일 때에도 차이를 표시한다. */
export function formatValue(item: CheckItem): string | null {
  const { value, threshold } = item
  if (value == null) return null
  switch (item.id) {
    case 'jeonse_ratio':
    case 'senior_debt_ratio': {
      const ratio = percent.format(value)
      if (threshold == null) return ratio
      const limit = percent.format(threshold)
      if (ratio === limit && value !== threshold)
        return `${limit} ${value > threshold ? '초과' : '미만'} / 기준 ${limit}`
      return `${ratio} / 기준 ${limit}`
    }
    case 'guarantee_insurance':
      return threshold == null ? won(value) : `${won(value)} / 한도 ${won(threshold)}`
    case 'prior_mortgage':
      return won(value)
    case 'recent_transfer':
      return threshold == null ? `${value}일` : `${value}일 / 기준 ${threshold}일`
    default:
      return null
  }
}

/** 안내 항목의 금액 기준 (최우선변제: 보증금과 지역 기준 금액) */
export function formatInfoValue(item: CheckItem): string | null {
  if (item.id !== 'priority_repayment' || item.value == null) return null
  return item.threshold == null
    ? readWon(item.value)
    : `${readWon(item.value)} / 기준 ${readWon(item.threshold)} 이하`
}

export type ItemState = 'pass' | 'fail' | 'unknown'

/** checked + passed true/false 만 통과·미통과. missing·unreadable 은 절대 통과로 보지 않는다 */
export function itemState(item: CheckItem): ItemState {
  if (item.status !== 'checked' || typeof item.passed !== 'boolean') return 'unknown'
  return item.passed ? 'pass' : 'fail'
}

export type RegistryIssue = 'mismatch' | 'unmatched' | 'unreadable'

/**
 * 등기부 항목이 unreadable 로 온 이유. 엔진은 따로 코드를 주지 않고
 * evidence 를 "확인 필요. {사유}" 로 보낸다 (ai engine/check.py, engine/market/address.py).
 * - mismatch: 읽었지만 입력한 동·층·호와 표제부가 다름 ("…다릅니다.")
 * - unmatched: 읽었지만 동·호를 맞춰 보지 못함 ("…확인할 수 없습니다." 등)
 * - unreadable: 등기부 자체를 읽지 못함
 */
export function registryIssue(items: readonly CheckItem[]): RegistryIssue | null {
  const held = items.filter((i) => REGISTRY_IDS.has(i.id) && i.status === 'unreadable')
  if (held.length === 0) return null
  const reasons = held.map((i) => i.evidence?.trim() ?? '')
  if (reasons.some((r) => r.startsWith('확인 필요.') && r.endsWith('다릅니다.'))) return 'mismatch'
  if (reasons.some((r) => r.startsWith('확인 필요.') && !r.includes('읽지 못'))) return 'unmatched'
  return 'unreadable'
}

/** 확인 못 한 항목의 이유. 엔진이 근거를 주면 그대로 쓴다 */
export function unknownReason(item: CheckItem): string {
  if (item.evidence) return item.evidence
  if (item.id in HOW_TO_CHECK) {
    return `확인하지 않았어요. ${HOW_TO_CHECK[item.id as UserCheckKey]}`
  }
  if (item.status === 'unreadable') return '자료를 읽지 못했어요.'
  if (REGISTRY_IDS.has(item.id)) return '등기부 확인에 필요한 자료가 없어요.'
  return '자료가 없어 확인하지 못했어요.'
}

export const lawPrecedentUrl = (caseNo: string) =>
  `https://www.law.go.kr/판례/(${encodeURIComponent(caseNo)})`

/** 공공기관 공식 안내 (docs/design-harness.md 5-4) */
export const HUG_PORTAL_URL = 'https://www.khug.or.kr/jeonse/'
export const PUBLIC_LINKS = [
  {
    name: 'HUG 안심전세포털',
    desc: '임대인 보증사고 이력·전세 정보 조회',
    url: HUG_PORTAL_URL,
  },
  {
    name: '전세피해지원센터',
    desc: '전세 피해 상담과 지원 (HUG 운영)',
    url: HUG_PORTAL_URL,
  },
  {
    name: '대한법률구조공단 132',
    desc: '무료 법률 상담',
    url: 'https://www.klac.or.kr/',
  },
] as const
