import { render, screen } from '@testing-library/react'
import type { ProcessingStatus } from '../api/contracts'
import { PROCESSING_STATUSES, StatusBadge, statusView } from './StatusBadge'

describe('StatusBadge', () => {
  it('covers all 7 backend statuses with distinct labels', () => {
    expect(PROCESSING_STATUSES).toEqual([
      'UPLOADED',
      'OCR_PROCESSING',
      'EXTRACTING',
      'REVIEWING',
      'RETAKE_REQUIRED',
      'COMPLETED',
      'FAILED',
    ])
    const labels = PROCESSING_STATUSES.map((s) => statusView(s).label)
    expect(new Set(labels).size).toBe(7)
  })

  it.each([
    ['UPLOADED', '대기 중', 'badge--neutral'],
    ['OCR_PROCESSING', '글자 읽는 중', 'badge--progress'],
    ['EXTRACTING', '항목 정리 중', 'badge--progress'],
    ['REVIEWING', '조건 검토 중', 'badge--progress'],
    ['RETAKE_REQUIRED', '다시 찍기', 'badge--caution'],
    ['COMPLETED', '분석 완료', 'badge--safe'],
    ['FAILED', '분석 실패', 'badge--warning'],
  ] as const)('%s → %s', (status, label, cls) => {
    const { container } = render(<StatusBadge status={status} />)
    expect(screen.getByText(label)).toHaveClass(cls)
    // 색만으로 구분하지 않도록 아이콘을 함께 그린다
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('opens results, tracks progress and retake, and re-uploads failures', () => {
    expect(statusView('COMPLETED').action).toBe('open')
    expect(statusView('REVIEWING').action).toBe('track')
    expect(statusView('RETAKE_REQUIRED').action).toBe('track')
    expect(statusView('FAILED').action).toBe('retry')
  })

  it('falls back to "분석 중" for a status the frontend does not know yet', () => {
    expect(statusView('NEW_STATE' as ProcessingStatus)).toMatchObject({
      label: '분석 중',
      tone: 'progress',
      action: 'track',
    })
  })
})
