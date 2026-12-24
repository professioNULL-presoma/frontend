import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { parseFindings, type Analysis } from '../api/analysis'
import { mockAnalysis } from '../data/analysisResult'
import { AllFindingsView, sortFindings } from './AllFindingsView'

const analysis: Analysis = { ...mockAnalysis, findings: parseFindings(mockAnalysis.findings) }

type HarnessProps = { onShowQuestions?: () => void; onBack?: () => void }

function Harness({ onShowQuestions = vi.fn(), onBack = vi.fn() }: HarnessProps) {
  const [picked, setPicked] = useState<string[]>([])
  return (
    <AllFindingsView
      analysis={analysis}
      picked={picked}
      onPicksChange={setPicked}
      onBack={onBack}
      onShowQuestions={onShowQuestions}
    />
  )
}

const titles = () =>
  screen.getAllByRole('article').map((a) => within(a).getByRole('heading').textContent)

describe('AllFindingsView', () => {
  it('sorts by risk, then by section', () => {
    const sorted = sortFindings(analysis.findings)
    expect(sorted.map((f) => f.riskLevel)).toEqual([
      'CAUTION',
      'CAUTION',
      'CHECK',
      'CHECK',
      'CHECK',
      'GOOD',
      'GOOD',
      'GOOD',
    ])
    // 확인 안에서는 상의할 점(DISCUSS)이 빠진 내용(MISSING)보다 먼저
    expect(sorted[2]!.category).toBe('DISCUSS')
  })

  it('shows every finding, including good ones', () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: '분석한 항목 8개' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(8)
    expect(screen.getByText('계약 기간은 2년이에요')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '전체 8개' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters by risk level', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: '양호 3개' }))
    expect(screen.getByRole('button', { name: '양호 3개' })).toHaveAttribute('aria-pressed', 'true')
    expect(titles()).toEqual([
      '계약 기간은 2년이에요',
      '월세는 매월 25일에 내요',
      '계약이 끝나면 보증금을 바로 돌려받아요',
    ])
    await userEvent.click(screen.getByRole('button', { name: '주의 2개' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('shares picked questions and opens the question screen', async () => {
    const onShowQuestions = vi.fn()
    render(<Harness onShowQuestions={onShowQuestions} />)
    const first = screen.getAllByRole('article')[0]!
    await userEvent.click(within(first).getByRole('button', { name: /원문 근거 보기/ }))
    await userEvent.click(within(first).getByRole('button', { name: '질문에 추가' }))
    await userEvent.click(screen.getByRole('button', { name: '집주인에게 물어볼 질문 1개 보기' }))
    expect(onShowQuestions).toHaveBeenCalledOnce()
  })

  it('has no question button on good findings', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: '양호 3개' }))
    const good = screen.getAllByRole('article')[0]!
    await userEvent.click(within(good).getByRole('button', { name: /원문 근거 보기|자세히 보기/ }))
    expect(within(good).queryByRole('button', { name: /질문에 추가/ })).not.toBeInTheDocument()
  })
})
