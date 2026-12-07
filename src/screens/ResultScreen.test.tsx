import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getAnalysis, parseFindings, type Analysis } from '../api/analysis'
import { ContractError } from '../api/contracts'
import { mockAnalysis } from '../data/analysisResult'
import { ResultScreen, ResultView } from './ResultScreen'

vi.mock('../api/analysis', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/analysis')>()),
  getAnalysis: vi.fn(),
}))
const load = vi.mocked(getAnalysis)

const analysis: Analysis = { ...mockAnalysis, findings: parseFindings(mockAnalysis.findings) }

describe('ResultView', () => {
  it('summarises the contract', () => {
    render(<ResultView analysis={analysis} />)
    expect(screen.getByText(/확인할 조건이/)).toHaveTextContent('5개 있어요')
    expect(screen.getByText(/부산 금정구 원룸 · 2026\.11\.20 분석/)).toBeInTheDocument()
    expect(screen.getByText(/주의할 점 2개, 확인할 점 3개/)).toBeInTheDocument()
    expect(screen.getByText('1,000만원')).toBeInTheDocument()
    expect(screen.getByText('50만원')).toBeInTheDocument()
    expect(screen.getByText('주의 2')).toBeInTheDocument()
    expect(screen.getByText('양호 3')).toBeInTheDocument()
  })

  it('groups findings by screen section, leaving good ones to a single row', () => {
    render(<ResultView analysis={analysis} />)
    const section = (name: RegExp) =>
      screen.getByRole('heading', { name }).closest('section') as HTMLElement
    expect(within(section(/꼭 알아야 할 점/)).getAllByRole('article')).toHaveLength(2)
    expect(within(section(/집주인과 상의할 점/)).getAllByRole('article')).toHaveLength(1)
    expect(within(section(/계약서에 빠진 내용/)).getAllByRole('article')).toHaveLength(2)
    expect(screen.queryByText('계약 기간은 2년이에요')).not.toBeInTheDocument()
    expect(screen.getByText('양호 3개 항목은 문제없어요')).toBeInTheDocument()
  })

  it('links the good-findings row to all findings', async () => {
    const onShowAll = vi.fn()
    render(<ResultView analysis={analysis} onShowAll={onShowAll} />)
    await userEvent.click(screen.getByRole('button', { name: /양호 3개 항목은 문제없어요/ }))
    expect(onShowAll).toHaveBeenCalledOnce()
  })

  it('shows a dash for amounts the contract does not have', () => {
    render(
      <ResultView
        analysis={{
          ...analysis,
          conditions: { ...analysis.conditions, monthlyRentAmount: null },
        }}
      />,
    )
    expect(screen.getByText('계약서에서 찾지 못했어요')).toBeInTheDocument()
  })

  it('says nothing stood out when there is nothing to check', () => {
    render(
      <ResultView
        analysis={{
          ...analysis,
          findings: analysis.findings.filter((f) => f.riskLevel === 'GOOD'),
        }}
      />,
    )
    expect(screen.getByText(/눈에 띄는 문제는/)).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('counts added questions in the bottom CTA', async () => {
    const onShowQuestions = vi.fn()
    render(<ResultView analysis={analysis} onShowQuestions={onShowQuestions} />)
    await userEvent.click(screen.getByRole('button', { name: '질문에 추가' }))
    expect(screen.getByRole('button', { name: '질문에 추가됨' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(screen.getByRole('button', { name: '집주인에게 물어볼 질문 1개 보기' }))
    expect(onShowQuestions).toHaveBeenCalledWith(['f1'])
  })
})

describe('ResultScreen', () => {
  beforeEach(() => load.mockReset())

  const setup = () => {
    const props = {
      contractId: 'c-1',
      accessToken: 't',
      onBack: vi.fn(),
      picked: [],
      onPicksChange: vi.fn(),
      onShowQuestions: vi.fn(),
      onNotReady: vi.fn(),
      onUnauthorized: vi.fn(),
    }
    render(<ResultScreen {...props} />)
    return props
  }

  it('loads the analysis of the chosen contract', async () => {
    load.mockResolvedValue(analysis)
    setup()
    expect(screen.getByText('결과를 불러오고 있어요')).toBeInTheDocument()
    expect(await screen.findByText(/확인할 조건이/)).toBeInTheDocument()
    expect(load).toHaveBeenCalledWith('c-1', 't')
  })

  it('goes back to the progress screen when the result is not ready (409)', async () => {
    load.mockRejectedValueOnce(new ContractError('ANALYSIS_NOT_READY', ''))
    const props = setup()
    await vi.waitFor(() => expect(props.onNotReady).toHaveBeenCalledWith('c-1'))
  })

  it('logs out when the session has expired (401)', async () => {
    load.mockRejectedValueOnce(new ContractError('UNAUTHORIZED', ''))
    const props = setup()
    await vi.waitFor(() => expect(props.onUnauthorized).toHaveBeenCalled())
  })

  it('offers the way home for an unknown contract (404)', async () => {
    load.mockRejectedValueOnce(new ContractError('CONTRACT_NOT_FOUND', ''))
    const props = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('계약서를 찾을 수 없어요.')
    await userEvent.click(screen.getByRole('button', { name: '내역으로' }))
    expect(props.onBack).toHaveBeenCalled()
  })

  it('retries after a network error', async () => {
    load.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(analysis)
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('결과를 불러오지 못했어요.')
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText(/확인할 조건이/)).toBeInTheDocument()
  })
})
