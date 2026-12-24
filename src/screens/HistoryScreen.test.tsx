import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setMockContracts, type ContractSummary } from '../api/contracts'
import { HistoryScreen, REFRESH_INTERVAL_MS, formatDate } from './HistoryScreen'

const c = (over: Partial<ContractSummary>): ContractSummary => ({
  id: crypto.randomUUID(),
  title: '부산 금정구 원룸',
  processingStatus: 'COMPLETED',
  createdAt: '2026-11-20T14:12:00+09:00',
  ...over,
})

const setup = () => {
  const props = {
    accessToken: 't',
    onOpen: vi.fn(),
    onTrack: vi.fn(),
    onRetry: vi.fn(),
    onNew: vi.fn(),
    onSelectTab: vi.fn(),
    onUnauthorized: vi.fn(),
  }
  render(<HistoryScreen {...props} />)
  return props
}

describe('HistoryScreen', () => {
  it('formats dates in KST', () => {
    expect(formatDate('2026-11-20T23:30:00Z')).toBe('2026.11.21')
  })

  it('lists contracts with their status and opens completed ones', async () => {
    const done = c({})
    const reviewing = c({ title: null, processingStatus: 'REVIEWING' })
    setMockContracts([reviewing, done])
    const props = setup()
    await screen.findByText('부산 금정구 원룸')
    const list = screen.getByRole('list', { name: '내 계약서' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('제목 없는 계약서')
    expect(rows[0]).toHaveTextContent('조건 검토 중')
    expect(rows[0]).toHaveTextContent('분석 3/3 단계예요')
    await userEvent.click(within(rows[0]!).getByRole('button'))
    expect(props.onTrack).toHaveBeenCalledWith(reviewing)
    await userEvent.click(within(rows[1]!).getByRole('button'))
    expect(props.onOpen).toHaveBeenCalledWith(done)
  })

  it('lets failed contracts be uploaded again as the same contract', async () => {
    const failed = c({ processingStatus: 'FAILED' })
    setMockContracts([failed])
    const props = setup()
    await userEvent.click(await screen.findByRole('button', { name: /분석 실패/ }))
    expect(props.onRetry).toHaveBeenCalledWith(failed)
    expect(props.onNew).not.toHaveBeenCalled()
  })

  it('opens the retake guide for retake-required contracts', async () => {
    const retake = c({ processingStatus: 'RETAKE_REQUIRED' })
    setMockContracts([retake])
    const props = setup()
    await userEvent.click(await screen.findByRole('button', { name: /다시 찍기/ }))
    expect(props.onTrack).toHaveBeenCalledWith(retake)
    expect(props.onNew).not.toHaveBeenCalled()
  })

  it('shows the empty state', async () => {
    setMockContracts([])
    setup()
    expect(await screen.findByText('아직 분석한 계약서가 없어요')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '새 계약서 분석하기' })).toBeInTheDocument()
  })

  it('shows only the logo on top and the tab bar below the list', async () => {
    setMockContracts([c({})])
    const props = setup()
    expect(screen.getByRole('heading', { level: 1, name: '집사' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '로그아웃' })).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['홈', '상담', '새 분석', '체크리스트', '마이페이지'])
    expect(within(nav).getByRole('button', { name: '홈' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: '내 계약서' })).toBeInTheDocument()
    expect(await screen.findByText('1건')).toBeInTheDocument()

    await userEvent.click(within(nav).getByRole('button', { name: '마이페이지' }))
    expect(props.onSelectTab).toHaveBeenCalledWith('my')
    await userEvent.click(within(nav).getByRole('button', { name: '체크리스트' }))
    expect(props.onSelectTab).toHaveBeenCalledWith('checklist')
    await userEvent.click(within(nav).getByRole('button', { name: '새 계약서 분석하기' }))
    expect(props.onNew).toHaveBeenCalledOnce()
  })

  it('refreshes the list without the loading skeleton', async () => {
    setMockContracts([c({ title: '처음 계약서' })])
    setup()
    await screen.findByText('처음 계약서')
    setMockContracts([c({ title: '새로 온 계약서' })])
    await userEvent.click(screen.getByRole('button', { name: '새로고침' }))
    expect(screen.queryByLabelText('내역 불러오는 중')).not.toBeInTheDocument()
    expect(await screen.findByText('새로 온 계약서')).toBeInTheDocument()
  })

  describe('while a contract is being analyzed', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('reloads the list until the analysis is done', async () => {
      const id = crypto.randomUUID()
      setMockContracts([c({ id, processingStatus: 'REVIEWING' })])
      setup()
      expect(await screen.findByText('조건 검토 중')).toBeInTheDocument()

      setMockContracts([c({ id, processingStatus: 'COMPLETED' })])
      await act(() => vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS + 600))
      expect(screen.getByText('분석 완료')).toBeInTheDocument()
    })

    it('does not reload when nothing is in progress', async () => {
      setMockContracts([c({ processingStatus: 'RETAKE_REQUIRED' })])
      setup()
      await screen.findByText('다시 찍기')
      setMockContracts([c({ title: '바뀐 계약서' })])
      await act(() => vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 2))
      expect(screen.queryByText('바뀐 계약서')).not.toBeInTheDocument()
    })
  })
})
