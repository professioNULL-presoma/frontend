import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AddressFields } from './AddressFields'
import { restoreAddress, validateAddress } from './addressInput'

const base = '부산시 가상구 테스트로 101'

function Example() {
  const [value, setValue] = useState({ base: '', dong: '', ho: '' })
  return (
    <>
      <AddressFields value={value} onChange={setValue} />
      <output>{validateAddress(value).address}</output>
    </>
  )
}

describe('주소 입력', () => {
  it('동·호를 따로 받고 0을 유지한 주소 한 줄로 만든다', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.type(screen.getByRole('textbox', { name: '기본 주소' }), base)
    await user.type(screen.getByRole('textbox', { name: '동 (선택)' }), '101')
    const ho = screen.getByRole('textbox', { name: '호 (선택)' })
    expect(ho).toHaveAttribute('inputmode', 'numeric')
    await user.type(ho, '0301')
    expect(screen.getByRole('status')).toHaveTextContent(base + ' 101동 0301호')
    await user.clear(ho)
    await user.type(ho, '0')
    await user.tab()
    expect(ho).toHaveAccessibleDescription('호수를 숫자 1~5자리로 입력해 주세요.')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('동호를 추정하지 않고 지번 메모 앞에만 입력한 호를 붙인다', () => {
    expect(validateAddress({ base, dong: '', ho: '' }).address).toBe(base)
    const noted = base + ' [가상동 1-2]'
    expect(validateAddress({ base: noted, dong: '', ho: '0301' }).address).toBe(
      base + ' 0301호 [가상동 1-2]',
    )
  })

  it.each(['부산 가상구', '경기 수원 가상구'])('축약한 지역 %s도 유지한다', (region) => {
    const base = region + ' 예시로 101'
    expect(validateAddress({ base, dong: '', ho: '301' }).address).toBe(base + ' 301호')
  })

  it('행정구역이 있는 한 글자 법정동 지번을 허용한다', () => {
    const base = '부산시 가상구 중동 15-1'
    expect(validateAddress({ base, dong: '', ho: '301' }).address).toBe(base + ' 301호')
  })

  it('도로명 뒤 쉼표로 구분한 건물명과 호수는 재시도 때 그대로 복원한다', () => {
    const address = '부산광역시 가상구 테스트로 102, 샘플빌 0301호'
    const fields = restoreAddress(address)
    expect(fields).toEqual({ base: '부산광역시 가상구 테스트로 102, 샘플빌', dong: '', ho: '0301' })
    expect(validateAddress(fields).address).toBe(address)
  })

  it.each([
    ['', '301', '301호'],
    ['제101동', '제0301호', '101동 0301호'],
    ['A동', '301호', 'A동 301호'],
    ['가', ' 003 ', '가동 003호'],
    ['101 동', ' 301 호 ', '101동 301호'],
  ])('동 %s, 호 %s의 단위를 한 번만 붙인다', (dong, ho, result) => {
    expect(validateAddress({ base, dong, ho }).address).toBe(base + ' ' + result)
  })

  it.each([
    ['', '', '301'],
    [base + ' 301호', '', '301'],
    [base + ', 샘플빌', '', ''],
    [base + ', 가동', '', '301'],
    [base + ', A동', '101', '301'],
    [base + ', 제101동', '101', '301'],
    [base + ', 샘플빌101동', '101', '301'],
    [base + ', 1층', '', '301'],
    [base + ', 샘플빌 301호', '', '301'],
    [base + ', 샘플빌, 샘플빌', '', '301'],
    [base + ' (가상동, )', '', '301'],
    ['제가동 42', '', '301'],
    ['가상임차인 부산시 가상구 테스트로 101', '', '301'],
    ['입력예제 임차인 이름 테스트로 101', '', '301'],
    ['부산 수원 가상구 테스트로 101', '', '301'],
    ['부산시 부산시 가상구 테스트로 101', '', '301'],
    [base + ' 101동 301', '', '301'],
    [base, '101동 301호', '301'],
    [base, '00', '301'],
    [base, '101동동', '301'],
    [base, '제동', '0301'],
    [base, '', '301호호'],
    [base, '', '0'],
    [base, '', '-3'],
    [base, 'A', ''],
    [base, '동', '1'],
    [base, '', '301-1'],
    [base, '', '123456'],
    ['가'.repeat(193) + '로 12', '101', '301'],
  ])('모호하거나 중복된 입력은 조합하지 않는다', (base, dong, ho) => {
    expect(validateAddress({ base, dong, ho }).address).toBeNull()
  })

  it('제출 오류는 필드별로 연결하고 선택 항목은 비워도 된다', () => {
    render(<AddressFields value={{ base: '', dong: '', ho: '' }} onChange={vi.fn()} showErrors />)
    expect(screen.getByRole('textbox', { name: '기본 주소' })).toBeInvalid()
    expect(screen.getByRole('textbox', { name: '동 (선택)' })).toBeValid()
    expect(screen.getByRole('textbox', { name: '호 (선택)' })).toBeValid()
  })
})

it.each([
  ['', '', ''],
  [' 301호', '', '301'],
  [' 제101동 제0301호', '101', '0301'],
  [' 가동 031호', '가', '031'],
  [' A동301호', 'A', '301'],
])('저장한 주소의 명시적인 동·호만 분리한다 %s', (suffix, dong, ho) => {
  expect(restoreAddress(base + suffix)).toEqual({ base, dong, ho })
})
it.each([' 101동 301', ' 301호 301호', ' 101동 101동 301호', ' 000호', ' 101동'])(
  '모호한 접미사 %s는 그대로 남겨 재확인한다',
  (suffix) => {
    const saved = base + suffix
    expect(restoreAddress(saved)).toEqual({ base: saved, dong: '', ho: '' })
    expect(validateAddress(restoreAddress(saved)).address).toBeNull()
  },
)
