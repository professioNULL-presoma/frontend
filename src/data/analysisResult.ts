import type { Analysis } from '../api/analysis'

/**
 * 목 응답: GET /contracts/{id}/analysis 의 data.
 * findings는 백엔드가 AI 응답을 그대로 저장한 모양(snake_case, harness docs/findings.md v0.3)이다.
 */
export const mockAnalysis: Omit<Analysis, 'findings'> & { findings: unknown[] } = {
  contractId: '00000000-0000-4000-8000-000000000003',
  title: '부산 금정구 원룸',
  processingStatus: 'COMPLETED',
  reviewId: '00000000-0000-4000-9000-000000000003',
  summary:
    '보증금 1,000만 원, 월세 50만 원, 관리비 7만 원인 계약이에요. 주의할 점 2개, 확인할 점 3개를 찾았어요. 특히 원상복구, 중도 퇴실 조건은 계약 전에 꼭 확인해 보세요.',
  completedAt: '2026-11-20T14:14:00+09:00',
  conditions: {
    propertyType: 'ONE_ROOM',
    propertyAddressMasked: '부산광역시 금정구 가상로 12, 3층 ***호',
    depositAmount: 10_000_000,
    monthlyRentAmount: 500_000,
    maintenanceFeeAmount: 70_000,
  },
  findings: [
    {
      id: 'f1',
      category: 'MUST_KNOW',
      risk_level: 'CAUTION',
      topic: 'RESTORATION',
      title: '퇴실할 때 도배·장판 비용을 내가 내요',
      explanation: '평소에 살면서 생긴 자연스러운 낡음까지 임차인이 고쳐 놓아야 한다는 조건이에요.',
      actions: ['원상복구 범위를 "고의·과실로 생긴 손상"으로 좁혀 달라고 요청하기'],
      evidence: [
        {
          page: 2,
          clause_label: '특약 3항',
          text: '임차인은 퇴실 시 도배 및 장판 교체 비용 일체를 부담한다.',
          bbox: null,
        },
      ],
      question: '살면서 자연스럽게 낡은 부분도 도배·장판 비용을 내야 하나요?',
      law_refs: [],
    },
    {
      id: 'f2',
      category: 'MUST_KNOW',
      risk_level: 'CAUTION',
      topic: 'EARLY_TERMINATION',
      title: '중도 퇴실하면 새 세입자와 중개수수료를 내가 책임져요',
      explanation:
        '계약 기간 중에 나가려면 다음 세입자를 직접 구하고, 그 중개수수료도 내야 한다는 조건이에요.',
      actions: [
        '중도 퇴실 가능성이 있다면 부담 범위를 줄일 수 있는지 상의하기',
        '새 세입자를 못 구하면 보증금은 언제 돌려받는지 확인하기',
      ],
      evidence: [
        {
          page: 2,
          clause_label: '특약 4항',
          text: '계약기간 내 중도 퇴실 시 임차인이 새 임차인을 구하고 중개수수료를 부담한다.',
          bbox: null,
        },
      ],
      question: '중도 퇴실할 때 새 세입자를 못 구하면 보증금은 언제 돌려주시나요?',
      law_refs: [],
    },
    {
      id: 'f3',
      category: 'DISCUSS',
      risk_level: 'CHECK',
      topic: 'USE_RESTRICTION',
      title: '반려동물을 키우면 바로 계약이 해지될 수 있어요',
      explanation: '어기면 해지된다는 조건이 넓게 적혀 있어요.',
      actions: ['반려동물 계획이 있다면 미리 허락받고 특약에 적어 두기'],
      evidence: [
        {
          page: 2,
          clause_label: '특약 5항',
          text: '임차인이 반려동물을 사육할 경우 임대인은 즉시 계약을 해지할 수 있다.',
          bbox: null,
        },
      ],
      question: '소형 반려동물도 키우면 안 되나요?',
      law_refs: [],
    },
    {
      id: 'f4',
      category: 'MISSING',
      risk_level: 'CHECK',
      topic: 'MAINTENANCE_FEE',
      title: '관리비에 무엇이 포함되는지 적혀 있지 않아요',
      explanation: '7만 원에 수도·인터넷이 포함되는지 계약서에서 알 수 없어요.',
      actions: ['포함 항목을 계약서 특약에 적어 달라고 요청하기'],
      evidence: [
        { page: 1, clause_label: '제5조', text: '관리비는 월 7만원으로 한다.', bbox: null },
      ],
      question: '관리비 7만 원에 수도, 인터넷, 전기 중 무엇이 포함되나요?',
      law_refs: [],
    },
    {
      id: 'f5',
      category: 'MISSING',
      risk_level: 'CHECK',
      topic: 'MOVE_IN_REGISTRATION',
      title: '전입신고·확정일자 내용이 없어요',
      explanation: '보증금을 지키려면 입주하는 날 전입신고와 확정일자를 받아 두는 게 좋아요.',
      actions: ['입주일에 전입신고가 가능한지 확인하기'],
      evidence: [],
      question: '입주하는 날 바로 전입신고를 해도 되나요?',
      law_refs: [],
    },
    {
      id: 'f6',
      category: 'MUST_KNOW',
      risk_level: 'GOOD',
      topic: 'LEASE_TERM',
      title: '계약 기간은 2년이에요',
      explanation: '2026년 12월 1일부터 2028년 11월 30일까지 24개월이에요.',
      actions: [],
      evidence: [
        {
          page: 1,
          clause_label: '제2조',
          text: '임대차 기간은 2026년 12월 1일부터 2028년 11월 30일까지로 한다.',
          bbox: null,
        },
      ],
      question: null,
      law_refs: [],
    },
    {
      id: 'f7',
      category: 'MUST_KNOW',
      risk_level: 'GOOD',
      topic: 'RENT',
      title: '월세는 매월 25일에 내요',
      explanation: '지급일이 정확히 적혀 있어요.',
      actions: [],
      evidence: [
        { page: 1, clause_label: '제1조', text: '차임은 매월 25일에 지불한다.', bbox: null },
      ],
      question: null,
      law_refs: [],
    },
    {
      id: 'f8',
      category: 'MUST_KNOW',
      risk_level: 'GOOD',
      topic: 'DEPOSIT',
      title: '계약이 끝나면 보증금을 바로 돌려받아요',
      explanation: '계약 종료일에 보증금을 돌려준다고 적혀 있어요.',
      actions: [],
      evidence: [
        {
          page: 1,
          clause_label: '제4조',
          text: '임대인은 계약 종료 시 보증금을 임차인에게 반환한다.',
          bbox: null,
        },
      ],
      question: null,
      law_refs: [],
    },
  ],
}

/** 1000 → "1,000만원", 15000 → "1억 5,000만원" */
export function formatManwon(v: number): string {
  const eok = Math.floor(v / 10000)
  const man = v % 10000
  const parts = [eok ? `${eok}억` : '', man ? `${man.toLocaleString('ko-KR')}만원` : '']
  const s = parts.filter(Boolean).join(' ')
  return man ? s : `${s}원`
}

/** 원 단위 금액. 10,000,000 → "1,000만원", 55,500 → "55,500원" */
export function formatWon(won: number): string {
  if (won > 0 && won % 10000 === 0) return formatManwon(won / 10000)
  return `${won.toLocaleString('ko-KR')}원`
}

const PROPERTY_TYPES: Record<string, string> = {
  ONE_ROOM: '원룸',
  OFFICETEL: '오피스텔',
  APARTMENT: '아파트',
  VILLA: '빌라',
  HOUSE: '주택',
}
export const propertyTypeLabel = (t: string | null) => (t ? (PROPERTY_TYPES[t] ?? null) : null)
