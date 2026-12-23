import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/checks'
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
  sessionStorage.clear()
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

  it('401이면 다시 로그인으로 보낸다', async () => {
    vi.spyOn(api, 'listChecks').mockRejectedValue(new api.CheckError('UNAUTHORIZED', 'x', 401))
    const p = props()
    render(<ChecklistTabScreen {...p} />)
    await vi.waitFor(() => expect(p.onUnauthorized).toHaveBeenCalled())
  })
})
