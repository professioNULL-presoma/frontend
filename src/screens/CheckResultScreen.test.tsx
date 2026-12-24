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
  it.each(['notice', 'disclaimer'] as const)(
    '%s가 없는 완료 응답은 점수만 표시하지 않는다',
    async (field) => {
      const response = completed(false)
      response.result![field] = ''
      vi.spyOn(api, 'getCheck').mockResolvedValue(response)
      render(<CheckResultScreen {...props()} />)
      expect(await screen.findByText('확인 결과를 불러오지 못했어요.')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: /개 확인/ })).toBeNull()
    },
  )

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

    it('완료 결과가 비어 있으면 무한 조회하지 않고 다시 불러오게 한다', async () => {
      const get = vi.spyOn(api, 'getCheck').mockResolvedValue({ ...completed(false), result: null })
      render(<CheckResultScreen {...props()} />)
      expect(await screen.findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(api.CHECK_POLL_MS * 2))
      expect(get).toHaveBeenCalledTimes(1)
    })

    it('상세 FAILED 이후에는 조회를 멈추고 새 등기부를 받는다', async () => {
      vi.spyOn(api, 'isDetailedCheck').mockReturnValue(true)
      const get = vi.spyOn(api, 'getCheck').mockResolvedValue({
        checkId: 'c1',
        status: 'FAILED',
        result: null,
        failure: { code: 'CHECK_FAILED', message: 'raw' },
      })
      const p = props()
      render(<CheckResultScreen {...p} />)
      await userEvent.click(await screen.findByRole('button', { name: '등기부 다시 올리기' }))
      expect(p.onRegistry).toHaveBeenCalledOnce()
      expect(p.onRetry).not.toHaveBeenCalled()
      await act(() => vi.advanceTimersByTimeAsync(api.CHECK_POLL_MS * 2))
      expect(get).toHaveBeenCalledTimes(1)
    })
  })

  it('1단계(grade null)는 등급을 숨기고 score 숫자를 그대로 쓴다', async () => {
    vi.spyOn(api, 'isDetailedCheck').mockReturnValue(false)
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

  it.each([
    [true, null, 'missing'],
    [undefined, '2026-12-18', 'missing'],
    [undefined, null, 'unreadable'],
    [true, '2026-12-18', 'unreadable'],
  ] as const)(
    '상세 확인에서 등급이 없으면 재제출을 안내한다 (%s, %s, %s)',
    async (submitted, viewed, status) => {
      vi.spyOn(api, 'isDetailedCheck').mockReturnValue(submitted)
      const check = completed(false)
      check.result!.registry_viewed_on = viewed
      for (const item of check.result!.items) {
        if (['prior_mortgage', 'title_restriction', 'recent_transfer'].includes(item.id))
          item.status = status
      }
      vi.spyOn(api, 'getCheck').mockResolvedValue(check)
      const p = props()
      render(<CheckResultScreen {...p} />)
      await userEvent.click(await screen.findByRole('button', { name: '등기부 다시 올리기' }))
      expect(p.onRegistry).toHaveBeenCalledOnce()
      expect(screen.queryByText(/등급|등기부로 상세 확인하기/)).not.toBeInTheDocument()
      expect(
        screen.getByText(
          status === 'unreadable' ? '등기부를 읽지 못했어요' : '등기부 항목을 확인하지 못했어요',
        ),
      ).toBeInTheDocument()
      expect(screen.getByText(check.result!.notice)).toBeInTheDocument()
    },
  )

  it.each([
    ['확인 필요. 입력한 호수와 등기부 표제부의 호수가 다릅니다.', '입력한 동·호와 등기부가 달라요'],
    ['확인 필요. 입력한 동과 등기부 표제부의 동이 다릅니다.', '입력한 동·호와 등기부가 달라요'],
    [
      '확인 필요. 등기부 표제부에서 호수를 확인할 수 없습니다.',
      '등기부와 주소를 맞춰 보지 못했어요',
    ],
    ['확인 필요. 등기부를 읽지 못해 입력한 호수와 대조할 수 없습니다.', '등기부를 읽지 못했어요'],
    ['갑구 판독 불가', '등기부를 읽지 못했어요'],
  ])('등기부를 확인하지 못한 이유에 맞는 제목을 보여 준다 (%s)', async (evidence, title) => {
    vi.spyOn(api, 'isDetailedCheck').mockReturnValue(true)
    const check = completed(false)
    for (const item of check.result!.items) {
      if (['prior_mortgage', 'title_restriction', 'recent_transfer'].includes(item.id)) {
        item.status = 'unreadable'
        item.passed = null
        item.evidence = evidence
      }
    }
    vi.spyOn(api, 'getCheck').mockResolvedValue(check)
    render(<CheckResultScreen {...props()} />)
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    if (title !== '등기부를 읽지 못했어요')
      expect(screen.queryByText('등기부를 읽지 못했어요')).not.toBeInTheDocument()
  })

  it('입력 기록이 사라진 내역은 미제출로 단정하지 않고 계약 조건을 다시 받는다', async () => {
    vi.spyOn(api, 'isDetailedCheck').mockReturnValue(undefined)
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(false))
    const p = props()
    render(<CheckResultScreen {...p} input={null} />)
    await userEvent.click(await screen.findByRole('button', { name: '계약 조건 다시 입력하기' }))
    expect(p.onRetry).toHaveBeenCalledOnce()
    expect(screen.queryByText(/등기부로 더 확인|등기부를 읽지 못했어요/)).not.toBeInTheDocument()
  })

  it.each([false, true])(
    '등급을 확정하는 엔진 안내 한 문장만 고친다 (등기부 제출 %s)',
    async (submitted) => {
      vi.spyOn(api, 'isDetailedCheck').mockReturnValue(submitted)
      const check = completed(false)
      const scope =
        '점수 대상 11개 중 2개를 확인했고 2개가 기준을 통과했습니다. 9개는 자료가 없거나 읽지 못해 확인하지 못했습니다.'
      const stale = submitted
        ? ' 등기부 열람일(2026-10-18)이 계약일보다 30일 넘게 앞서 있습니다. 그 뒤에 생긴 등기는 반영되지 않았으니 최신 등기부로 다시 확인해 보세요.'
        : ''
      check.result!.score = { checked: 2, passed: 2, missing: 9 }
      check.result!.registry_viewed_on = submitted ? '2026-10-18' : null
      check.result!.notice =
        scope + ' 등기부를 올리면 근저당과 권리 제한까지 확인해 등급을 알려 드립니다.' + stale
      vi.spyOn(api, 'getCheck').mockResolvedValue(check)
      render(<CheckResultScreen {...props()} />)
      expect(
        await screen.findByText(
          scope + ' 등기부 항목을 하나라도 확인해야 등급을 표시합니다.' + stale,
        ),
      ).toBeInTheDocument()
      expect(screen.queryByText(/등급을 알려 드립니다/)).not.toBeInTheDocument()
      expect(screen.getByText(check.result!.disclaimer)).toBeInTheDocument()
    },
  )

  it('호수가 다른 상세 결과는 열람일이 없어도 엔진 설명과 주소 수정 경로를 제공한다', async () => {
    vi.spyOn(api, 'isDetailedCheck').mockReturnValue(true)
    const check = completed(false)
    check.result!.score = { checked: 2, passed: 2, missing: 9 }
    check.result!.notice =
      '입력한 호수와 등기부 표제부의 호수가 다릅니다. 등기부가 필요한 항목은 점수에서 제외했습니다. 점수 대상 11개 중 2개를 확인했고 2개가 기준을 통과했습니다. 입력 주소와 등기부의 소재지, 동·층·호를 확인한 뒤 다시 시도해 주세요.'
    for (const item of check.result!.items) {
      if (
        [
          'prior_mortgage',
          'title_restriction',
          'recent_transfer',
          'guarantee_insurance',
          'senior_debt_ratio',
          'priority_repayment',
        ].includes(item.id)
      ) {
        Object.assign(item, {
          status: 'unreadable',
          passed: null,
          value: null,
          threshold: null,
          evidence: '확인 필요. 입력한 호수와 등기부 표제부의 호수가 다릅니다.',
        })
      }
    }
    vi.spyOn(api, 'getCheck').mockResolvedValue(check)
    const p = props()
    render(<CheckResultScreen {...p} />)
    expect(await screen.findByText(check.result!.notice)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '등기부 다시 올리기' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '주소와 계약 조건 수정하기' }))
    expect(p.onRetry).toHaveBeenCalledOnce()
  })

  it('계정이나 확인 ID가 바뀌면 이전 결과를 숨기고 다른 ID의 응답을 거절한다', async () => {
    vi.spyOn(api, 'getCheck').mockResolvedValue(completed(true))
    const p = props()
    const { rerender } = render(<CheckResultScreen {...p} />)
    await screen.findByText('주의')
    rerender(<CheckResultScreen {...p} accessToken="next" checkId="c2" input={null} />)
    expect(screen.queryByText('주의')).not.toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('확인 결과를 불러오지 못했어요.')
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

  it('가상 결과도 보증보험에 원 단위를 쓰고 잘못된 조문과 가상 사건번호를 넣지 않는다', async () => {
    const check = completed(true)
    vi.spyOn(api, 'getCheck').mockResolvedValue(check)
    render(<CheckResultScreen {...props()} />)
    expect(await screen.findByText('100,000,000원 / 한도 120,000,000원')).toBeInTheDocument()
    const illegal = screen.getByRole('region', { name: '건물이 위반건축물은 아닌지' })
    expect(within(illegal).queryByRole('button', { name: /관련 법령/ })).not.toBeInTheDocument()
    expect(
      check.result!.items.find((item) => item.id === 'recent_transfer')?.precedents ?? [],
    ).toEqual([])
  })

  it('안내 항목은 통과·미통과 배지 없이 보여 준다', async () => {
    const check = completed(true)
    const priority = check.result!.items.find((item) => item.id === 'priority_repayment')!
    priority.law_refs = [
      {
        law_name: '가상 법령',
        article: '제1조',
        title: '가상 제목',
        text: '가상 조문',
        effective_date: null,
        url: null,
      },
    ]
    vi.spyOn(api, 'getCheck').mockResolvedValue(check)
    render(<CheckResultScreen {...props()} />)
    const info = await screen.findByRole('region', { name: '함께 알아 두세요' })
    expect(within(info).getByText('소액임차인 최우선변제')).toBeInTheDocument()
    expect(within(info).getByText('잔금 전 등기 변동')).toBeInTheDocument()
    for (const label of ['기준 통과', '기준 미통과', '확인 못 함'])
      expect(within(info).queryByText(label)).not.toBeInTheDocument()
    await userEvent.click(within(info).getAllByRole('button', { name: /관련 법령/ })[0]!)
    expect(within(info).getByText('가상 조문')).toBeInTheDocument()
  })

  it.each(['PROCESSING', 'FAILED'] as const)(
    '%s 화면은 현재 계정의 응답 주소만 표시한다',
    async (status) => {
      const address = '가상시 예시로 1 101동 0101호'
      const response = {
        checkId: 'c1',
        status,
        result: null,
        failure: status === 'FAILED' ? { code: 'CHECK_FAILED', message: 'raw' } : null,
      }
      vi.spyOn(api, 'getCheck')
        .mockResolvedValueOnce({ ...response, address })
        .mockResolvedValue({ ...response, address: null })
      const p = props()
      const { rerender } = render(<CheckResultScreen {...p} input={null} />)
      expect(await screen.findByText(address)).toBeInTheDocument()
      rerender(<CheckResultScreen {...p} accessToken="next" />)
      expect(screen.queryByText(address)).not.toBeInTheDocument()
      await screen.findByText(
        status === 'FAILED' ? '확인을 마치지 못했어요' : '공공 데이터를 확인하고 있어요',
      )
      expect(screen.queryByText(input.address)).not.toBeInTheDocument()
    },
  )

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

  it('재로그인 뒤에는 서버에 저장한 동·호만 표시하고 계약 조건을 다시 입력받는다', async () => {
    const address = '가상시 예시로 1 101동 0101호'
    vi.spyOn(api, 'getCheck').mockResolvedValue({ ...completed(false), address })
    render(<CheckResultScreen {...props()} input={null} />)
    expect(await screen.findByText(address)).toBeInTheDocument()
    expect(screen.queryByText(/· 보증금/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '계약 조건 다시 입력하기' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '등기부로 상세 확인하기' })).not.toBeInTheDocument()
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
