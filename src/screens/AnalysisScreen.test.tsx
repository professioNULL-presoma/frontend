import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  ContractError,
  getContractStatus,
  type ContractSummary,
  type ProcessingStatus,
} from '../api/contracts'
import { AnalysisScreen, POLL_MS, PUBLISH_WAIT_TRIES } from './AnalysisScreen'

// 상태 조회만 가짜로 바꾼다
vi.mock('../api/contracts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/contracts')>()),
  getContractStatus: vi.fn(),
}))
const lookup = vi.mocked(getContractStatus)
const summary = (processingStatus: ProcessingStatus): ContractSummary => ({
  id: 'c-1',
  title: null,
  processingStatus,
  createdAt: '2026-12-01T10:00:00+09:00',
})

const setup = () => {
  const props = {
    contractId: 'c-1',
    accessToken: 't',
    onCompleted: vi.fn(),
    onRetake: vi.fn(),
    onHome: vi.fn(),
    onUnauthorized: vi.fn(),
  }
  render(<AnalysisScreen {...props} />)
  return props
}

describe('AnalysisScreen', () => {
  beforeEach(() => lookup.mockReset())
  afterEach(() => vi.useRealTimers())

  it('shows which step the analysis is on (05)', async () => {
    lookup.mockResolvedValue(summary('EXTRACTING'))
    setup()
    const current = await screen.findByText('항목 정리')
    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps[0]).toHaveTextContent('완료')
    expect(current.closest('li')).toHaveAttribute('aria-current', 'step')
    expect(steps[2]).toHaveTextContent('대기')
    expect(screen.getByText('보증금·월세 같은 항목을 찾고 있어요')).toBeInTheDocument()
  })

  it('keeps asking until the analysis is done, then opens the result', async () => {
    vi.useFakeTimers()
    lookup
      .mockResolvedValueOnce(summary('OCR_PROCESSING'))
      .mockResolvedValueOnce(summary('REVIEWING'))
      .mockResolvedValue(summary('COMPLETED'))
    const props = setup()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText('사진에서 글자를 읽고 있어요')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(screen.getByText('불리한 조건이 없는지 살펴보고 있어요')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(props.onCompleted).toHaveBeenCalledWith('c-1')
    expect(lookup).toHaveBeenCalledTimes(3)
  })

  it('waits instead of bouncing to the result while the result is not published', async () => {
    vi.useFakeTimers()
    const done = (hasResult: boolean) => ({ ...summary('COMPLETED'), hasResult })
    lookup.mockResolvedValueOnce(done(false)).mockResolvedValue(done(true))
    const props = setup()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(props.onCompleted).not.toHaveBeenCalled()
    expect(screen.getByText('분석을 마치고 결과를 정리하고 있어요')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getAllByText('완료')).toHaveLength(3)
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(props.onCompleted).toHaveBeenCalledWith('c-1')
  })

  it('stops waiting for an unpublished result and offers a retry', async () => {
    vi.useFakeTimers()
    lookup.mockResolvedValue({ ...summary('COMPLETED'), hasResult: false })
    const props = setup()
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * (PUBLISH_WAIT_TRIES + 1)))
    expect(lookup).toHaveBeenCalledTimes(PUBLISH_WAIT_TRIES + 1)
    expect(screen.getByRole('alert')).toHaveTextContent('결과를 아직 불러올 수 없어요')
    expect(props.onCompleted).not.toHaveBeenCalled()
    vi.useRealTimers()
    lookup.mockResolvedValue({ ...summary('COMPLETED'), hasResult: true })
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await vi.waitFor(() => expect(props.onCompleted).toHaveBeenCalledWith('c-1'))
  })

  it('stops asking when the screen closes', async () => {
    vi.useFakeTimers()
    lookup.mockResolvedValue(summary('OCR_PROCESSING'))
    const { unmount } = render(
      <AnalysisScreen
        contractId="c-1"
        accessToken="t"
        onCompleted={vi.fn()}
        onRetake={vi.fn()}
        onHome={vi.fn()}
        onUnauthorized={vi.fn()}
      />,
    )
    await act(() => vi.advanceTimersByTimeAsync(0))
    unmount()
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    expect(lookup).toHaveBeenCalledTimes(1)
  })

  it('guides a retake when the photo was unreadable (05-1)', async () => {
    lookup.mockResolvedValue(summary('RETAKE_REQUIRED'))
    const props = setup()
    expect(await screen.findByRole('heading', { name: /다시 찍어 주세요/ })).toBeInTheDocument()
    expect(
      screen.getByText('종이를 평평하게 펴고 네 모서리가 다 보이게 찍어요'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '다시 찍어서 올리기' }))
    expect(props.onRetake).toHaveBeenCalledOnce()
  })

  it('names the pages to retake when the server knows them', async () => {
    lookup.mockResolvedValue({ ...summary('RETAKE_REQUIRED'), retakePages: [3, 1] })
    setup()
    expect(await screen.findByText(/1쪽, 3쪽의 글자를 읽기 어려워요/)).toBeInTheDocument()
  })

  it('shows the failure reason from the server', async () => {
    lookup.mockResolvedValue({
      ...summary('FAILED'),
      failure: { code: 'OCR_FAILED', message: '사진에서 글자를 읽지 못했어요.' },
    })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('사진에서 글자를 읽지 못했어요.')
  })

  it('tells the user when the analysis failed', async () => {
    lookup.mockResolvedValue(summary('FAILED'))
    const props = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('분석하지 못했어요')
    await userEvent.click(screen.getByRole('button', { name: '다시 올리기' }))
    expect(props.onRetake).toHaveBeenCalledOnce()
  })

  it('logs out when the token expired', async () => {
    // 계속 거부하게(mockRejectedValue) 두면 vitest 가 그 오류를 테스트 실패로 잡아서 한 번만 거부한다
    lookup.mockRejectedValueOnce(new ContractError('UNAUTHORIZED', '로그인이 만료됐어요.'))
    const props = setup()
    await act(async () => {})
    expect(props.onUnauthorized).toHaveBeenCalledOnce()
  })

  it('lets the user try again when the status could not be loaded', async () => {
    lookup.mockRejectedValueOnce(new Error('network')).mockResolvedValue(summary('UPLOADED'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('분석 상태를 불러오지 못했어요.')
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('곧 분석을 시작해요')).toBeInTheDocument()
  })
})
