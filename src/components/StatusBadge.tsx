import type { ProcessingStatus } from '../api/contracts'
import { Badge, type Tone } from './Badge'
import type { IconName } from './Icon'

export type StatusView = {
  tone: Tone
  icon?: IconName
  /** 배지 문구 */
  label: string
  /** 목록에서 날짜 옆에 붙는 보조 문구 */
  sub: string
  /** 눌렀을 때: 결과 보기, 진행 상황 보기(05·05-1), 다시 올리기 */
  action: 'open' | 'track' | 'retry'
}

/**
 * 분석 상태 7종의 문구·톤·아이콘·동작. toss.md "badge · 분석 상태" 표와 같게 유지한다.
 * 상태 값은 backend contracts.processing_status (V1, V2 마이그레이션).
 */
const VIEWS: Record<ProcessingStatus, StatusView> = {
  UPLOADED: { tone: 'neutral', label: '대기 중', sub: '곧 분석을 시작해요', action: 'track' },
  OCR_PROCESSING: {
    tone: 'progress',
    label: '글자 읽는 중',
    sub: '분석 1/3 단계예요',
    action: 'track',
  },
  EXTRACTING: {
    tone: 'progress',
    label: '항목 정리 중',
    sub: '분석 2/3 단계예요',
    action: 'track',
  },
  REVIEWING: { tone: 'progress', label: '조건 검토 중', sub: '분석 3/3 단계예요', action: 'track' },
  RETAKE_REQUIRED: {
    tone: 'caution',
    icon: 'camera',
    label: '다시 찍기',
    sub: '글자가 잘 안 보여요',
    action: 'track',
  },
  COMPLETED: { tone: 'safe', label: '분석 완료', sub: '결과 보기', action: 'open' },
  FAILED: { tone: 'warning', label: '분석 실패', sub: '다시 올려주세요', action: 'retry' },
}

export const PROCESSING_STATUSES = Object.keys(VIEWS) as ProcessingStatus[]

/** 모르는 상태 값이 오면(백엔드가 먼저 추가한 경우) 진행 중으로 보여준다. */
export const statusView = (status: ProcessingStatus): StatusView =>
  VIEWS[status] ?? { tone: 'progress', label: '분석 중', sub: '분석하고 있어요', action: 'track' }

export function StatusBadge({ status }: { status: ProcessingStatus }) {
  const v = statusView(status)
  return (
    <Badge tone={v.tone} icon={v.icon}>
      {v.label}
    </Badge>
  )
}
