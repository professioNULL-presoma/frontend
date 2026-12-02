import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { saveSession } from './api/auth'
import { ContractError, getContractStatus, listContracts, uploadContract } from './api/contracts'

vi.mock('./api/contracts', { spy: true })
vi.mock('./components/ServerStatus', () => ({ ServerStatus: () => null }))

afterEach(() => {
  sessionStorage.clear()
  history.replaceState(null, '', '#/')
  vi.restoreAllMocks()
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
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  saveSession({ accessToken: 'test-token', user: { nickname: '테스트' } })
  history.replaceState(null, '', '#/')
  history.pushState(null, '', '#/upload')
  render(<App />)
  Object.defineProperty(screen.getByRole('main'), 'scrollTo', { value: vi.fn() })

  const user = userEvent.setup()
  await user.upload(
    screen.getByTestId('file-input'),
    new File(['pdf'], 'test.pdf', { type: 'application/pdf' }),
  )
  await user.click(screen.getByRole('checkbox', { name: '모두 동의하기' }))
  await user.click(await screen.findByRole('button', { name: '확인' }))
  await screen.findByRole('dialog', { name: '계약서 이미지 처리 동의' })
  await user.click(await screen.findByRole('button', { name: '확인' }))

  const button = screen.getByRole('button', { name: '분석 시작하기' })
  act(() => {
    button.click()
    button.click()
  })
  expect(submit).toHaveBeenCalledOnce()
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
  expect(submit.mock.calls[1]?.[0]).toBe(submit.mock.calls[0]?.[0])
  await user.click(screen.getByRole('button', { name: '내역에서 기다리기' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('계약서가 등록됐어요.'))
})
