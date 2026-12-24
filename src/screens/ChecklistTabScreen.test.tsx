import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/checks'
import { clearCheckSession } from '../api/checkSession'
import { ChecklistTabScreen } from './ChecklistTabScreen'

const props = () => ({
  accessToken: 't',
  onStart: vi.fn(),
  onOpen: vi.fn(),
  onNew: vi.fn(),
  onSelectTab: vi.fn(),
  onUnauthorized: vi.fn(),
})

afterEach(() => {
  vi.restoreAllMocks()
  clearCheckSession()
})

describe('ChecklistTabScreen', () => {
  it('확인 시작하기와 체크리스트 탭이 켜져 있다', async () => {
    vi.spyOn(api, 'listChecks').mockResolvedValue({ items: [], page: 0, size: 20, hasNext: false })
    const p = props()
    render(<ChecklistTabScreen {...p} />)
    expect(await screen.findByText('아직 확인한 집이 없어요.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '체크리스트' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await userEvent.click(screen.getByRole('button', { name: '확인 시작하기' }))
    expect(p.onStart).toHaveBeenCalled()
  })

  it('내 확인 내역을 보여 주고 더 보기로 다음 쪽을 붙인다', async () => {
    api.saveCheckInput('a', {
      address: '부산광역시 가상구 테스트로 102',
      deposit: 1,
      monthlyRent: 0,
      contractDate: '2026-12-20',
      otherDeposits: null,
      userChecks: {
        contract_party: null,
        deposit_account: null,
        tax_arrears: null,
        landlord_hug_list: null,
      },
    })
    const list = vi
      .spyOn(api, 'listChecks')
      .mockResolvedValueOnce({
        items: [{ checkId: 'a', status: 'COMPLETED', createdAt: '2026-12-20T01:00:00Z' }],
        page: 0,
        size: 20,
        hasNext: true,
      })
      .mockResolvedValueOnce({
        items: [{ checkId: 'b', status: 'PROCESSING', createdAt: '2026-12-19T01:00:00Z' }],
        page: 1,
        size: 20,
        hasNext: false,
      })
    const p = props()
    render(<ChecklistTabScreen {...p} />)
    await userEvent.click(
      await screen.findByRole('button', { name: /부산광역시 가상구 테스트로 102/ }),
    )
    expect(p.onOpen).toHaveBeenCalledWith('a')
    await userEvent.click(screen.getByRole('button', { name: '더 보기' }))
    expect(
      await screen.findByRole('button', { name: /체크리스트 확인.*확인 중/ }),
    ).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('t', 1)
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument()
  })

  it('재로그인 후 세션에 입력이 없어도 동·호를 표시하고 더 보기에서 같은 주소의 다른 건을 연다', async () => {
    clearCheckSession()
    const address = '가상시 예시로 1 101동 0101호'
    const row = {
      checkId: 'new',
      status: 'COMPLETED',
      createdAt: '2026-12-20T01:00:00Z',
      address,
    } as const
    vi.spyOn(api, 'listChecks')
      .mockResolvedValueOnce({ items: [row], page: 0, size: 20, hasNext: true })
      .mockResolvedValueOnce({
        items: [
          { ...row, checkId: 'detail', address: '  ' + address + '  ' },
          { ...row, checkId: 'legacy', address: null },
          { ...row, checkId: 'blank', address: '  ' },
        ],
        page: 1,
        size: 20,
        hasNext: false,
      })
    const p = props()
    render(<ChecklistTabScreen {...p} />)
    expect(await screen.findByText(address)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '더 보기' }))
    expect(await screen.findAllByText('체크리스트 확인')).toHaveLength(2)
    const rows = screen.getAllByRole('button', { name: /101동 0101호/ })
    expect(rows).toHaveLength(2)
    await userEvent.click(rows[1]!)
    expect(p.onOpen).toHaveBeenCalledWith('detail')
    expect(sessionStorage.getItem('jipsa.checkInputs')).toBeNull()
  })

  it('401이면 다시 로그인으로 보낸다', async () => {
    vi.spyOn(api, 'listChecks').mockRejectedValue(new api.CheckError('UNAUTHORIZED', 'x', 401))
    const p = props()
    render(<ChecklistTabScreen {...p} />)
    await vi.waitFor(() => expect(p.onUnauthorized).toHaveBeenCalled())
  })

  it('계정 변경 시 첫 쪽부터 새로 받고 이전 계정의 늦은 응답을 무시한다', async () => {
    let rejectMore!: (reason: Error) => void
    const next = new Promise<api.CheckPage>((_, reject) => {
      rejectMore = reject
    })
    const page = {
      items: [
        {
          checkId: 'old',
          address: '가상동 001호',
          status: 'FAILED',
          createdAt: '2026-12-20T01:00:00Z',
        },
      ],
      page: 0,
      size: 20,
      hasNext: true,
    } satisfies api.CheckPage
    const list = vi
      .spyOn(api, 'listChecks')
      .mockResolvedValueOnce(page)
      .mockReturnValueOnce(next)
      .mockResolvedValueOnce({ ...page, items: [], hasNext: false })
    const p = props()
    const { rerender } = render(<ChecklistTabScreen {...p} />)
    await userEvent.click(await screen.findByRole('button', { name: '더 보기' }))
    rerender(<ChecklistTabScreen {...p} accessToken="other" />)
    expect(screen.queryByText('가상동 001호')).not.toBeInTheDocument()
    expect(screen.queryByText('확인 못 마침')).not.toBeInTheDocument()
    expect(await screen.findByText('아직 확인한 집이 없어요.')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('other')
    await act(async () => rejectMore(new api.CheckError('UNAUTHORIZED', 'expired', 401)))
    expect(p.onUnauthorized).not.toHaveBeenCalled()
    expect(screen.queryByText('가상동 001호')).not.toBeInTheDocument()
    expect(screen.queryByText('확인 못 마침')).not.toBeInTheDocument()
  })

  it('더 보기가 실패하면 이전 내역을 유지하고 다시 받은 중복 ID를 한 번만 보여 준다', async () => {
    const page = {
      items: [{ checkId: 'a', status: 'PROCESSING', createdAt: '2026-12-20T01:00:00Z' }],
      page: 0,
      size: 20,
      hasNext: true,
    } satisfies api.CheckPage
    const list = vi
      .spyOn(api, 'listChecks')
      .mockResolvedValueOnce(page)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ...page, page: 1, hasNext: false })
    render(<ChecklistTabScreen {...props()} />)
    await userEvent.click(await screen.findByRole('button', { name: '더 보기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('내 확인 내역을 불러오지 못했어요')
    expect(screen.getByText('확인 중')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(list).toHaveBeenLastCalledWith('t', 1)
    expect(screen.getAllByText('확인 중')).toHaveLength(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
