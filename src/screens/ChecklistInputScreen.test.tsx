import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChecklistInputScreen } from './ChecklistInputScreen'

const setup = (onSubmit = vi.fn().mockResolvedValue(undefined)) => {
  render(<ChecklistInputScreen onBack={vi.fn()} onSubmit={onSubmit} />)
  return { onSubmit, button: screen.getByRole('button', { name: '기본 확인하기' }) }
}

const fillRequired = async () => {
  await userEvent.type(screen.getByLabelText('주소'), '부산광역시 가상구 테스트로 102')
  await userEvent.type(screen.getByLabelText('동·호수'), '301호')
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

  it('접수에 실패하면 오류를 보여 준다', async () => {
    const { button } = setup(
      vi.fn().mockRejectedValue(new Error('지금은 확인을 접수하지 못했어요.')),
    )
    await fillRequired()
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 확인을 접수하지 못했어요.')
  })
})
