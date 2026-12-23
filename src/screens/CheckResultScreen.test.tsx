import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/checks'
import type { Check, CheckInput } from '../api/checks'
import { CheckResultScreen } from './CheckResultScreen'

const input: CheckInput = {
  address: '부산광역시 가상구 테스트로 102 301호',
  deposit: 100_000_000,
  monthlyRent: 0,
  contractDate: '2026-12-20',
  otherDeposits: null,
  userChecks: {
    contract_party: true,
    deposit_account: true,
    tax_arrears: null,
    landlord_hug_list: true,
  },
}

const completed = (withRegistry: boolean): Check => ({
  checkId: 'c1',
  status: 'COMPLETED',
  result: api.mockResult(input, withRegistry),
  failure: null,
})

const props = () => ({
  checkId: 'c1',
  accessToken: 't',
  input,
  onBack: vi.fn(),
  onRegistry: vi.fn(),
  onRetry: vi.fn(),
  onUnauthorized: vi.fn(),
})

afterEach(() => vi.restoreAllMocks())

describe('CheckResultScreen', () => {
  describe('확인 중', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
    afterEach(() => vi.useRealTimers())

    it('PROCESSING 이면 3초마다 다시 조회하고 완료되면 결과를 보여 준다', async () => {
      const get = vi
        .spyOn(api, 'getCheck')
        .mockResolvedValueOnce({ checkId: 'c1', status: 'PROCESSING', result: null, failure: null })
        .mockResolvedValueOnce(completed(false))
      render(<CheckResultScreen {...props()} />)
      expect(await screen.findByText('공공 데이터를 확인하고 있어요')).toBeInTheDocument()
      expect(get).toHaveBeenCalledTimes(1)
      await act(() => vi.advanceTimersByTimeAsync(api.CHECK_POLL_MS))
      expect(get).toHaveBeenCalledTimes(2)
      expect(await screen.findByRole('heading', { name: /개 확인/ })).toBeInTheDocument()
    })

    it('화면을 떠나면 조회를 멈춘다', async () => {
      const get = vi
        .spyOn(api, 'getCheck')
        .mockResolvedValue({ checkId: 'c1', status: 'PROCESSING', result: null, failure: null })
      const { unmount } = render(<CheckResultScreen {...props()} />)
      await screen.findByText('공공 데이터를 확인하고 있어요')
      unmount()
      await act(() => vi.advanceTimersByTimeAsync(api.CHECK_POLL_MS * 3))
      expect(get).toHaveBeenCalledTimes(1)
    })
  })

  it('1단계(grade null)는 등급을 숨기고 score 숫자를 그대로 쓴다', async () => {
    const check = completed(false)
    vi.spyOn(api, 'getCheck').mockResolvedValue(check)
    const p = props()
    render(<CheckResultScreen {...p} />)
    const { checked, passed, missing } = check.result!.score
    expect(
      await screen.findByRole('heading', {
        name: `${checked + missing}개 중 ${checked}개 확인, ${passed}개 통과`,
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('공공기관 기준 확인 결과')).not.toBeInTheDocument()
    expect(screen.getByText(`확인 못 함 ${missing}`)).toBeInTheDocument()
    // notice 와 disclaimer 를 같이 보여 준다
    expect(screen.getByText(check.result!.notice)).toBeInTheDocument()
    expect(screen.getByText(check.result!.disclaimer)).toBeInTheDocument()
    // 입력값(주소)은 화면이 들고 와서 보여 준다
    expect(screen.getByText(/부산광역시 가상구 테스트로 102 301호/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '등기부로 상세 확인하기' }))
    expect(p.onRegistry).toHaveBeenCalled()
  })

  it('등기부 항목이 missing 이면 통과로 보이지 않는다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(false))
    render(<CheckResultScreen {...props()} />)
    const group = await screen.findByRole('region', { name: '앞선 빚·권리 제한이 없는지' })
    expect(within(group).getAllByText('확인 못 함')).toHaveLength(3)
    expect(within(group).queryByText('기준 통과')).not.toBeInTheDocument()
  })

  it('2단계는 등급·열람일을 보여 주고 상세 확인 버튼이 없다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(true))
    render(<CheckResultScreen {...props()} />)
    expect(await screen.findByText('주의')).toBeInTheDocument()
    expect(screen.getByText('공공기관 기준 확인 결과')).toBeInTheDocument()
    expect(screen.getByText('12월 18일 열람한 등기부 기준')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '등기부로 상세 확인하기' })).not.toBeInTheDocument()
  })

  it('안내 항목은 통과·미통과 배지 없이 보여 준다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(true))
    render(<CheckResultScreen {...props()} />)
    const info = await screen.findByRole('region', { name: '함께 알아 두세요' })
    expect(within(info).getByText('소액임차인 최우선변제')).toBeInTheDocument()
    expect(within(info).getByText('잔금 전 등기 변동')).toBeInTheDocument()
    for (const label of ['기준 통과', '기준 미통과', '확인 못 함'])
      expect(within(info).queryByText(label)).not.toBeInTheDocument()
  })

  it('실패하면 다시 확인하기를 보여 준다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue({
      checkId: 'c1',
      status: 'FAILED',
      result: null,
      failure: { code: 'CHECK_FAILED', message: '확인을 완료하지 못했습니다.' },
    })
    const p = props()
    render(<CheckResultScreen {...p} />)
    expect(
      await screen.findByRole('heading', { name: '확인을 마치지 못했어요' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '다시 확인하기' }))
    expect(p.onRetry).toHaveBeenCalled()
  })

  it('401이면 다시 로그인으로 보낸다', async () => {
    vi.spyOn(api, 'getCheck').mockRejectedValue(new api.CheckError('UNAUTHORIZED', 'x', 401))
    const p = props()
    render(<CheckResultScreen {...p} />)
    await vi.waitFor(() => expect(p.onUnauthorized).toHaveBeenCalled())
  })

  it('없는 결과면 찾을 수 없다고 알린다', async () => {
    vi.spyOn(api, 'getCheck').mockRejectedValue(new api.CheckError('CHECK_NOT_FOUND', 'x', 404))
    render(<CheckResultScreen {...props()} />)
    expect(
      await screen.findByRole('heading', { name: '확인 결과를 찾을 수 없어요.' }),
    ).toBeInTheDocument()
  })

  it('안전·위험·돌려받을 수 있다 같은 표현을 쓰지 않는다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(true))
    const { container } = render(<CheckResultScreen {...props()} />)
    await screen.findByText('주의')
    // 면책 문구의 "보증금 반환을 보장하지 않습니다"는 부정문이라 제외하고 본다
    const text = (container.textContent ?? '').replace(
      screen.getByText(/참고 정보입니다/).textContent ?? '',
      '',
    )
    expect(text).not.toMatch(/안전|위험|돌려받을 수|확률/)
  })
})
