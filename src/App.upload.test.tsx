import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { saveSession } from './api/auth'
import { readRegistry, writeRegistry } from './masking/pdf'
import {
  checkRetake,
  ContractError,
  getContractStatus,
  listContracts,
  retakeContract,
  uploadContract,
} from './api/contracts'

vi.mock('./api/contracts', { spy: true })
vi.mock('./masking/pdf', () => ({ readRegistry: vi.fn(), writeRegistry: vi.fn() }))
vi.mock('./components/ServerStatus', () => ({ ServerStatus: () => null }))

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  saveSession({ accessToken: 'test-token', user: { nickname: '테스트' } })
  history.replaceState(null, '', '#/')
  history.pushState(null, '', '#/upload')
})

afterEach(() => {
  sessionStorage.clear()
  history.replaceState(null, '', '#/')
  vi.restoreAllMocks()
})

async function selectContract(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(
    screen.getByTestId('file-input'),
    new File(['original fixture'], 'test.pdf', { type: 'application/pdf' }),
  )
  await user.click(screen.getByRole('checkbox', { name: '모두 동의하기' }))
  await user.click(await screen.findByRole('button', { name: '확인' }))
  await screen.findByRole('dialog', { name: '계약서 이미지 처리 동의' })
  await user.click(await screen.findByRole('button', { name: '확인' }))
}

it('cancels the default privacy review without requesting an upload', async () => {
  const submit = vi.mocked(uploadContract).mockClear()
  render(<App />)
  const user = userEvent.setup()
  await selectContract(user)
  await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
  await screen.findByRole('dialog', { name: '개인정보 가리기' })
  await user.click(screen.getByRole('button', { name: '닫기' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('전송을 취소했어요.')
  expect(submit).not.toHaveBeenCalled()
  expect(location.hash).toBe('#/upload')
})

it('clears a rejected PDF so the next selection can be reviewed on its own', async () => {
  const submit = vi.mocked(uploadContract).mockClear()
  vi.mocked(readRegistry).mockRejectedValueOnce(new Error('unsupported'))
  render(<App />)
  const user = userEvent.setup()
  await selectContract(user)
  const start = screen.getByRole('button', { name: '분석 시작하기' })
  await user.click(start)
  await user.click(await screen.findByRole('button', { name: '등기부 항목 확인하기' }))
  await user.click(await screen.findByRole('button', { name: '파일 다시 선택하기' }))
  await waitFor(() => expect(start).toBeDisabled())
  expect(screen.queryByRole('button', { name: '1쪽 삭제' })).toBeNull()
  await user.upload(
    screen.getByTestId('file-input'),
    new File(['replacement'], 'next.pdf', { type: 'application/pdf' }),
  )
  await user.click(start)
  expect(await screen.findByRole('button', { name: '임대차계약서 가리기' })).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '닫기' }))
})

it('ignores a late PDF export from a cancelled review when a new review is open', async () => {
  const user = userEvent.setup()
  const submit = vi.mocked(uploadContract).mockClear()
  let complete!: (file: File) => void
  vi.mocked(readRegistry).mockResolvedValueOnce([['[갑구]']])
  vi.mocked(writeRegistry).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve
    }),
  )
  render(<App />)
  await selectContract(user)
  const start = screen.getByRole('button', { name: '분석 시작하기' })
  await user.click(start)
  await user.click(await screen.findByRole('button', { name: '등기부 항목 확인하기' }))
  await user.click(await screen.findByRole('checkbox', { name: '개인정보가 없는지 확인했어요' }))
  await user.click(screen.getByRole('button', { name: '등기부 사본 만들기' }))
  await waitFor(() => expect(writeRegistry).toHaveBeenCalledOnce())
  await user.click(screen.getByRole('button', { name: '닫기' }))
  await user.click(start)
  const dialog = await screen.findByRole('dialog', { name: '개인정보 가리기' })
  await act(async () => complete(new File(['copy'], 'masked.pdf', { type: 'application/pdf' })))
  expect(dialog).toBeInTheDocument()
  expect(submit).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '닫기' }))
})

it('keeps one upload active across browser back, then opens analysis after a successful retry', async () => {
  let rejectUpload!: (error: Error) => void
  const contract = { contractId: 'contract-1' }
  const submit = vi.mocked(uploadContract)
  submit
    .mockReset()
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectUpload = reject
        }),
    )
    .mockResolvedValueOnce(contract)
  const summary = {
    id: contract.contractId,
    title: '가상 계약서',
    processingStatus: 'UPLOADED' as const,
    createdAt: '2026-12-01T00:00:00Z',
  }
  vi.mocked(getContractStatus).mockResolvedValue(summary)
  vi.mocked(listContracts).mockResolvedValueOnce([summary])
  const masked = new File(['masked fixture'], 'masked.pdf', { type: 'application/pdf' })
  const mask = vi.fn(async () => [masked])
  render(<App maskContractFiles={mask} />)
  Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })

  const user = userEvent.setup()
  await selectContract(user)

  const button = screen.getByRole('button', { name: '분석 시작하기' })
  act(() => {
    button.click()
    button.click()
  })
  await waitFor(() => expect(submit).toHaveBeenCalledOnce())
  expect(submit.mock.calls[0]?.[0].filesToUpload).toEqual([masked])
  expect(screen.getByRole('button', { name: '뒤로 가기' })).toBeDisabled()

  await act(async () => {
    const changed = new Promise<HashChangeEvent>((resolve) =>
      window.addEventListener('hashchange', resolve, { once: true }),
    )
    history.back()
    expect(new URL((await changed).newURL).hash).toBe('#/')
  })
  expect(location.hash).toBe('#/upload')
  expect(screen.getByRole('heading', { name: '계약서 등록' })).toBeInTheDocument()
  expect(submit).toHaveBeenCalledOnce()

  rejectUpload(new ContractError('UPLOAD_FAILED', '다시 시도해 주세요.'))
  expect(await screen.findByRole('alert')).toHaveTextContent('다시 시도해 주세요.')
  expect(screen.getByRole('button', { name: '뒤로 가기' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
  await screen.findByRole('heading', { name: '분석 중' })
  expect(location.hash).toBe('#/analysis/contract-1')
  expect(getContractStatus).toHaveBeenCalledWith(contract.contractId, 'test-token')
  expect(submit).toHaveBeenCalledTimes(2)
  expect(mask).toHaveBeenCalledOnce()
  expect(submit.mock.calls[1]?.[0]).toBe(submit.mock.calls[0]?.[0])
  await user.click(screen.getByRole('button', { name: '내역에서 기다리기' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('계약서가 등록됐어요.'))
})

describe('retake (#/retake/{id})', () => {
  const masked = new File(['masked fixture'], 'masked.pdf', { type: 'application/pdf' })
  const mask = vi.fn(async () => [masked])
  const status = {
    id: 'contract-9',
    title: null,
    processingStatus: 'UPLOADED' as const,
    createdAt: '2026-12-01T00:00:00Z',
  }
  beforeEach(() => {
    history.replaceState(null, '', '#/retake/contract-9')
    vi.mocked(getContractStatus).mockResolvedValue(status)
  })

  it('uploads again into the same contract and follows its analysis', async () => {
    const upload = vi.mocked(uploadContract).mockClear()
    const retake = vi.mocked(retakeContract).mockResolvedValueOnce({ contractId: 'contract-9' })
    render(<App maskContractFiles={mask} />)
    Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })
    expect(screen.getByRole('heading', { name: '다시 올리기' })).toBeInTheDocument()
    const user = userEvent.setup()
    await selectContract(user)
    await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
    await screen.findByRole('heading', { name: '분석 중' })
    expect(location.hash).toBe('#/analysis/contract-9')
    expect(retake).toHaveBeenCalledWith('contract-9', expect.anything(), 'test-token', {
      allowNew: false,
    })
    expect(upload).not.toHaveBeenCalled()
  })

  it('warns before a retake becomes a new contract on servers without the single API', async () => {
    vi.mocked(checkRetake).mockResolvedValueOnce('new')
    const retake = vi.mocked(retakeContract).mockResolvedValueOnce({ contractId: 'contract-10' })
    render(<App maskContractFiles={mask} />)
    Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })
    expect(await screen.findByText(/내역에 새 계약서로 추가돼요/)).toBeInTheDocument()
    const user = userEvent.setup()
    await selectContract(user)
    await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
    await screen.findByRole('heading', { name: '분석 중' })
    expect(retake).toHaveBeenCalledWith('contract-9', expect.anything(), 'test-token', {
      allowNew: true,
    })
  })

  it('does not open another contract while a retake is uploading', async () => {
    let finish!: (r: { contractId: string }) => void
    vi.mocked(retakeContract).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    )
    render(<App maskContractFiles={mask} />)
    Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })
    const user = userEvent.setup()
    await selectContract(user)
    await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
    await waitFor(() => expect(retakeContract).toHaveBeenCalled())
    await act(async () => {
      const changed = new Promise((r) => window.addEventListener('hashchange', r, { once: true }))
      location.hash = '#/retake/contract-other'
      await changed
    })
    await waitFor(() => expect(location.hash).toBe('#/retake/contract-9'))
    await act(async () => finish({ contractId: 'contract-9' }))
    await screen.findByRole('heading', { name: '분석 중' })
    expect(location.hash).toBe('#/analysis/contract-9')
  })

  it('shows the current state when someone already uploaded again (409)', async () => {
    vi.mocked(retakeContract).mockRejectedValueOnce(
      new ContractError('ANALYSIS_IN_PROGRESS', '이미 계약서를 분석하고 있어요.'),
    )
    render(<App maskContractFiles={mask} />)
    Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })
    const user = userEvent.setup()
    await selectContract(user)
    await user.click(screen.getByRole('button', { name: '분석 시작하기' }))
    await screen.findByRole('heading', { name: '분석 중' })
    expect(location.hash).toBe('#/analysis/contract-9')
  })
})
