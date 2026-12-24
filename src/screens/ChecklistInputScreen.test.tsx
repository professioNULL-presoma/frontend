import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CheckError } from '../api/checks'
import { ChecklistInputScreen } from './ChecklistInputScreen'

const setup = (onSubmit = vi.fn().mockResolvedValue(undefined)) => {
  render(<ChecklistInputScreen onBack={vi.fn()} onSubmit={onSubmit} />)
  return { onSubmit, button: screen.getByRole('button', { name: '기본 확인하기' }) }
}

const fillRequired = async () => {
  await userEvent.type(screen.getByLabelText('기본 주소'), '부산광역시 가상구 테스트로 102')
  await userEvent.type(screen.getByLabelText('호 (선택)'), '301호')
  await userEvent.type(screen.getByLabelText('보증금 (원)'), '100000000')
  await userEvent.type(screen.getByLabelText('월세 (원)'), '0')
  fireEvent.change(screen.getByLabelText('계약일'), { target: { value: '2026-12-20' } })
}

describe('ChecklistInputScreen', () => {
  it('주소·보증금·월세·계약일이 다 있어야 버튼이 켜진다', async () => {
    const { button } = setup()
    expect(button).toBeDisabled()
    await fillRequired()
    expect(button).toBeEnabled()
    expect(screen.getByText('1억원')).toBeInTheDocument()
  })

  it('계약일이 전체 날짜가 아니면 보내지 않는다', async () => {
    const { button } = setup()
    await fillRequired()
    fireEvent.change(screen.getByLabelText('계약일'), { target: { value: '' } })
    expect(button).toBeDisabled()
    expect(screen.getByText('계약일을 입력하면 버튼이 켜져요')).toBeInTheDocument()
  })

  it('빠진 항목 안내의 을/를을 마지막 낱말 받침에 맞춘다', async () => {
    setup()
    expect(screen.getByText('주소·보증금·월세·계약일을 입력하면 버튼이 켜져요')).toBeInTheDocument()
    await fillRequired()
    await userEvent.clear(screen.getByLabelText('월세 (원)'))
    expect(screen.getByText('월세를 입력하면 버튼이 켜져요')).toBeInTheDocument()
    expect(screen.queryByText(/\(를\)/)).not.toBeInTheDocument()
  })

  it('다른 임차인 보증금 빈칸은 null, 0은 0으로 보내고 모름은 null 그대로 보낸다', async () => {
    const { onSubmit, button } = setup()
    await fillRequired()
    const party = screen.getByRole('group', { name: '계약할 사람이 등기부의 소유자와 같나요?' })
    await userEvent.click(within(party).getByRole('button', { name: '예' }))
    const account = screen.getByRole('group', { name: '보증금을 소유자 명의 계좌로 보내나요?' })
    await userEvent.click(within(account).getByRole('button', { name: '아니요' }))
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenLastCalledWith({
      address: '부산광역시 가상구 테스트로 102 301호',
      deposit: 100_000_000,
      monthlyRent: 0,
      contractDate: '2026-12-20',
      otherDeposits: null,
      userChecks: {
        contract_party: true,
        deposit_account: false,
        tax_arrears: null,
        landlord_hug_list: null,
      },
    })

    await userEvent.type(screen.getByLabelText('다른 임차인 보증금 합계 (선택)'), '0')
    expect(screen.getByText('다른 임차인 보증금이 없다고 확인했어요.')).toBeInTheDocument()
    await userEvent.click(button)
    expect(onSubmit.mock.lastCall?.[0].otherDeposits).toBe(0)
  })

  it('이름을 받는 칸이 없다', () => {
    setup()
    expect(screen.queryByLabelText(/이름/)).not.toBeInTheDocument()
  })

  it('HUG 보증사고 이력 질문에 공식 페이지 링크가 있다', () => {
    setup()
    expect(screen.getByRole('link', { name: /HUG 안심전세포털에서 조회하기/ })).toHaveAttribute(
      'href',
      'https://www.khug.or.kr/jeonse/',
    )
  })

  it('HUG 이력과 세금 체납이 없어야 예, 미확인과 조회 결과 모름은 null이다', async () => {
    const { onSubmit, button } = setup()
    await fillRequired()
    const hug = within(screen.getByRole('group', { name: /HUG.*보증사고 이력이 없었나요/ }))
    const tax = within(screen.getByRole('group', { name: /납세증명서.*체납이 없었나요/ }))
    expect(hug.getByRole('button', { name: '모름', pressed: true })).toBeInTheDocument()
    for (const [h, t, expectedHug, expectedTax] of [
      ['아니요', '예', false, true],
      ['예', '아니요', true, false],
      ['모름', '모름', null, null],
    ] as const) {
      await userEvent.click(hug.getByRole('button', { name: h }))
      await userEvent.click(tax.getByRole('button', { name: t }))
      await userEvent.click(button)
      expect(onSubmit.mock.lastCall?.[0].userChecks).toMatchObject({
        landlord_hug_list: expectedHug,
        tax_arrears: expectedTax,
      })
    }
  })

  it('원 단위가 아닌 금액과 잘못된 쉼표는 지우거나 숫자로 바꾸지 않고 접수를 막는다', async () => {
    const { onSubmit, button } = setup()
    await fillRequired()
    for (const [label, value] of [
      ['보증금 (원)', '-1200'],
      ['월세 (원)', '1.5'],
      ['다른 임차인 보증금 합계 (선택)', '1억 2천만원'],
      ['다른 임차인 보증금 합계 (선택)', '1,00'],
      ['다른 임차인 보증금 합계 (선택)', '9007199254740993'],
    ] as const) {
      const field = screen.getByLabelText(label)
      fireEvent.change(field, { target: { value } })
      fireEvent.blur(field)
      expect(field).toHaveValue(value)
      expect(field).toBeInvalid()
      expect(field).toHaveAccessibleDescription(/원 단위 정수/)
      expect(button).toBeDisabled()
      fireEvent.submit(button.closest('form')!)
      expect(onSubmit).not.toHaveBeenCalled()
      fireEvent.change(field, { target: { value: '10,001' } })
      expect(button).toBeEnabled()
    }
    await userEvent.click(button)
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({
      deposit: 10001,
      monthlyRent: 10001,
      otherDeposits: 10001,
    })
  })

  it('다른 임차인 전체 보증금의 기준을 안내하고, 직접 입력한 쉼표와 일 원 단위를 보존한다', async () => {
    const { onSubmit, button } = setup()
    await fillRequired()
    const other = screen.getByLabelText('다른 임차인 보증금 합계 (선택)')
    await userEvent.type(other, '40,000,001')
    expect(other).toHaveAccessibleDescription('4,000만 1원')
    expect(screen.getByText(/본인을 뺀 다른 임차인 전체/)).toHaveTextContent(
      /다가구는 건물 전체, 다세대·오피스텔은 해당 호실/,
    )
    await userEvent.click(button)
    expect(onSubmit.mock.lastCall?.[0].otherDeposits).toBe(40000001)
  })

  it('접수 중에는 같은 폼 제출을 막고 실패 후에는 이전 입력으로 다시 보낸다', async () => {
    let fail!: (reason: Error) => void
    const pending = new Promise<void>((_, reject) => {
      fail = reject
    })
    const { button, onSubmit } = setup(
      vi.fn().mockReturnValueOnce(pending).mockResolvedValue(undefined),
    )
    await fillRequired()
    await userEvent.click(button)
    expect(button).toBeDisabled()
    fireEvent.submit(button.closest('form')!)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    fail(new Error('private error'))
    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 후 다시 시도해 주세요.')
    expect(screen.queryByText('private error')).not.toBeInTheDocument()
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(onSubmit.mock.calls[1]).toEqual(onSubmit.mock.calls[0])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('접수에 실패하면 오류를 보여 준다', async () => {
    const { button } = setup(
      vi
        .fn()
        .mockRejectedValue(new CheckError('HTTP_503', '지금은 확인을 접수하지 못했어요.', 503)),
    )
    await fillRequired()
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 확인을 접수하지 못했어요.')
  })
})

it('이전 요청을 다시 열어 호수만 고쳐도 동과 나머지 조건은 한 번씩만 보낸다', async () => {
  const initial = {
    address: '부산광역시 가상구 테스트로 102 101동 0301호 [가상동 12-3]',
    deposit: 50000000,
    monthlyRent: 0,
    contractDate: '2026-12-20',
    otherDeposits: 0,
    userChecks: {
      contract_party: true,
      deposit_account: false,
      tax_arrears: null,
      landlord_hug_list: null,
    },
  }
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(<ChecklistInputScreen initial={initial} onBack={vi.fn()} onSubmit={onSubmit} />)
  expect(screen.getByLabelText('기본 주소')).toHaveValue(
    '부산광역시 가상구 테스트로 102 [가상동 12-3]',
  )
  expect(screen.getByLabelText('동 (선택)')).toHaveValue('101')
  const ho = screen.getByLabelText('호 (선택)')
  expect(ho).toHaveValue('0301')
  await userEvent.clear(ho)
  const submit = screen.getByRole('button', { name: '기본 확인하기' })
  expect(submit).toBeDisabled()
  await userEvent.type(ho, '제0302호')
  await userEvent.click(submit)
  expect(onSubmit).toHaveBeenCalledWith({
    ...initial,
    address: initial.address.replace('0301호', '0302호'),
  })
})
