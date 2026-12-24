import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App } from './App'
import { saveSession, clearSession, loadSession, SESSION_UPDATED } from './api/session'
import { createCheck, loadCheckInput, saveCheckInput, type CheckInput } from './api/checks'
import { getConsentDocument } from './api/consents'
import { ApiError } from './api/client'

vi.mock('./api/checks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api/checks')>()),
  checkMode: 'live',
  createCheck: vi.fn(),
}))
vi.mock('./api/consents', { spy: true })
vi.mock('./components/ServerStatus', () => ({ ServerStatus: () => null }))

const input: CheckInput = {
  address: '가상구 테스트로 101',
  deposit: 100000000,
  monthlyRent: 0,
  contractDate: '2026-12-20',
  otherDeposits: null,
  userChecks: {
    contract_party: null,
    deposit_account: null,
    tax_arrears: null,
    landlord_hug_list: null,
  },
}
const login = (sessionId: string) =>
  saveSession({ sessionId, accessToken: sessionId, user: { nickname: '가상' } })
const navigate = (hash: string) =>
  act(() => {
    history.pushState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
function pendingReceipt() {
  type Receipt = Awaited<ReturnType<typeof createCheck>>
  let resolve!: (value: Receipt) => void
  const promise = new Promise<Receipt>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
function fill() {
  for (const [key, value] of Object.entries({
    '기본 주소': input.address,
    '보증금 (원)': '100000000',
    '월세 (원)': '0',
    계약일: input.contractDate,
  })) {
    fireEvent.change(screen.getByLabelText(key), { target: { value } })
  }
  fireEvent.click(screen.getByRole('button', { name: '기본 확인하기' }))
}
beforeEach(() => {
  login('first')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollTo = vi.fn()
  history.replaceState(null, '', '#/checklist')
})
afterEach(() => {
  clearSession()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  history.replaceState(null, '', '#/')
})

it('다른 화면에 갔다 돌아와도 진행 중인 기본 확인을 중복 접수하거나 새 입력을 덮지 않는다', async () => {
  const pending = pendingReceipt()
  vi.mocked(createCheck).mockReturnValueOnce(pending.promise)
  render(<App />)
  fill()
  navigate('#/consult')
  navigate('#/checklist')
  fill()
  expect(await screen.findByRole('alert')).toHaveTextContent('앞선 요청')
  expect(createCheck).toHaveBeenCalledTimes(1)
  await act(async () => pending.resolve({ checkId: 'old', status: 'PROCESSING' }))
  expect(location.hash).toBe('#/checklist')
  expect(loadCheckInput('old')?.address).toBe(input.address)
})

it('같은 탭에서 계정이 바뀌면 늦게 도착한 응답과 이전 입력을 무시한다', async () => {
  const pending = pendingReceipt()
  vi.mocked(createCheck).mockReturnValueOnce(pending.promise)
  saveCheckInput('first', input)
  render(<App />)
  fill()
  act(() => {
    login('second')
    window.dispatchEvent(new Event(SESSION_UPDATED))
  })
  await act(async () => pending.resolve({ checkId: 'late', status: 'PROCESSING' }))
  expect(loadCheckInput('first')).toBeNull()
  expect(loadCheckInput('late')).toBeNull()
  expect(screen.getByLabelText('기본 주소')).toHaveValue('')
  expect(location.hash).toBe('#/checklist')
})

it('등기부 동의 문서를 읽다가 401을 받으면 즉시 입력과 로그인 상태를 지운다', async () => {
  saveCheckInput('prev', input)
  vi.mocked(getConsentDocument).mockRejectedValueOnce(new ApiError(401, 'expired'))
  history.replaceState(null, '', '#/checklist/prev/registry')
  render(<App />)
  fireEvent.click(screen.getByRole('checkbox', { name: /등기부 처리 동의/ }))
  await waitFor(() => expect(loadSession()).toBeNull())
  expect(sessionStorage.getItem('jipsa.checkInputs')).toBeNull()
  expect(screen.queryByText(input.address)).toBeNull()
})
