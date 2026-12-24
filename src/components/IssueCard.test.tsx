import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Finding } from '../api/analysis'
import { IssueCard } from './IssueCard'

const finding: Finding = {
  id: 'a',
  category: 'MISSING',
  riskLevel: 'CHECK',
  topic: 'MAINTENANCE_FEE',
  title: '관리비에 무엇이 포함되는지 적혀 있지 않아요',
  explanation: '수도·인터넷 포함 여부가 계약서에 없어요.',
  actions: ['포함 항목을 특약에 적어 달라고 요청하기'],
  evidence: [{ page: 1, clauseLabel: '제5조', text: '관리비는 월 7만원으로 한다.' }],
  question: '관리비에 무엇이 포함되나요?',
}

describe('IssueCard', () => {
  it('shows the risk level and expands to the source quote and actions', async () => {
    render(<IssueCard finding={finding} added={false} onToggleQuestion={() => {}} />)
    expect(screen.getByText('확인')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: finding.title })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: '원문 근거 보기' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('계약서 원문 · 제5조')).toBeInTheDocument()
    expect(screen.getByText(/관리비는 월 7만원으로 한다/)).toBeInTheDocument()
    expect(screen.getByText('포함 항목을 특약에 적어 달라고 요청하기')).toBeInTheDocument()
  })

  it('says so when the contract has nothing about it', async () => {
    render(
      <IssueCard
        finding={{ ...finding, evidence: [] }}
        added={false}
        onToggleQuestion={() => {}}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: '자세히 보기' }))
    expect(screen.getByText('계약서에서 관련 내용을 찾지 못했어요.')).toBeInTheDocument()
  })

  it('falls back to the page number when the clause is unknown', () => {
    render(
      <IssueCard
        finding={{ ...finding, evidence: [{ page: 2, clauseLabel: null, text: '원문' }] }}
        defaultExpanded
        added={false}
        onToggleQuestion={() => {}}
      />,
    )
    expect(screen.getByText('계약서 원문 · 2쪽')).toBeInTheDocument()
  })

  it('reports question toggles, and hides the button without a question', async () => {
    const onToggle = vi.fn()
    const { rerender } = render(
      <IssueCard finding={finding} defaultExpanded added={false} onToggleQuestion={onToggle} />,
    )
    await userEvent.click(screen.getByRole('button', { name: '질문에 추가' }))
    expect(onToggle).toHaveBeenCalledWith('a')
    rerender(
      <IssueCard
        finding={{ ...finding, question: null }}
        defaultExpanded
        added={false}
        onToggleQuestion={onToggle}
      />,
    )
    expect(screen.queryByRole('button', { name: '질문에 추가' })).not.toBeInTheDocument()
  })
})
