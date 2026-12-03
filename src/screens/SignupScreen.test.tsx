import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MOCK_ACCOUNT } from '../api/auth'
import { getConsentDocument, setMockConsentDocument } from '../api/consents'
import { SignupScreen, validateSignup } from './SignupScreen'

const fill = async (email: string) => {
  await userEvent.type(screen.getByLabelText('이메일'), email)
  await userEvent.type(screen.getByLabelText('비밀번호'), 'abcd1234')
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'abcd1234')
  await userEvent.type(screen.getByLabelText('닉네임'), '새내기')
}

const agree = async () => {
  await userEvent.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용 동의/ }))
  await userEvent.click(await screen.findByRole('button', { name: '확인' }))
}

describe('validateSignup', () => {
  it('checks every field', () => {
    expect(
      validateSignup({
        email: 'x',
        password: 'short',
        confirm: 'diff',
        nickname: 'a',
        consent: false,
      }),
    ).toEqual({
      email: '이메일 형식이 맞지 않아요',
      password: '영문과 숫자를 섞어 8자 이상으로 입력해 주세요',
      confirm: '비밀번호가 서로 달라요',
      nickname: '닉네임은 2~20자로 입력해 주세요',
      consent: '필수 동의에 체크해 주세요',
    })
  })
})

describe('SignupScreen', () => {
  it('keeps the button off until all four fields are filled', async () => {
    render(<SignupScreen onBack={() => {}} onSignedUp={() => {}} />)
    const button = screen.getByRole('button', { name: '가입하기' })
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText('이메일'), 'a@b.cd')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'abcd1234')
    await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'abcd1234')
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText('닉네임'), '새내기')
    expect(button).toBeEnabled()
  })

  it('marks a field red when leaving it with a wrong value', async () => {
    render(<SignupScreen onBack={() => {}} onSignedUp={() => {}} />)
    await userEvent.type(screen.getByLabelText('비밀번호'), 'short')
    await userEvent.tab()
    expect(screen.getByLabelText('비밀번호')).toHaveAccessibleDescription(
      '영문과 숫자를 섞어 8자 이상으로 입력해 주세요',
    )
    await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'other')
    await userEvent.tab()
    expect(screen.getByLabelText('비밀번호 확인')).toHaveAccessibleDescription(
      '비밀번호가 서로 달라요',
    )
  })

  it('sends a lowercased email and accepts a 20-emoji nickname', async () => {
    const onSignedUp = vi.fn()
    render(<SignupScreen onBack={() => {}} onSignedUp={onSignedUp} />)
    await userEvent.type(screen.getByLabelText('이메일'), ' New2@Jipsa.KR ')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'abcd1234')
    await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'abcd1234')
    await userEvent.type(screen.getByLabelText('닉네임'), '🏠'.repeat(20))
    expect(screen.getByLabelText('닉네임')).toHaveValue('🏠'.repeat(20))
    await agree()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    await vi.waitFor(() => expect(onSignedUp).toHaveBeenCalledOnce(), { timeout: 3000 })
  })

  it('unchecks consent and asks again when the terms change after confirming', async () => {
    const original = await getConsentDocument('SIGNUP_PRIVACY')
    render(<SignupScreen onBack={() => {}} onSignedUp={() => {}} />)
    await fill('changed@jipsa.kr')
    await agree()
    // 확인한 뒤 서버에 새 버전 약관이 올라온다
    setMockConsentDocument({ ...original, id: 'new-version-id', version: 'v0.2' })
    try {
      await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
      expect(
        await screen.findByText(
          '약관이 새로 바뀌었어요. 내용을 다시 확인하고 동의해 주세요',
          {},
          { timeout: 3000 },
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /개인정보 수집·이용 동의/ })).not.toBeChecked()
    } finally {
      setMockConsentDocument(original)
    }
  })

  it('requires consent, then signs up and logs in', async () => {
    const onSignedUp = vi.fn()
    render(<SignupScreen onBack={() => {}} onSignedUp={onSignedUp} />)
    await fill('new@jipsa.kr')
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(screen.getByText('필수 동의에 체크해 주세요')).toBeInTheDocument()
    await agree()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    await vi.waitFor(() => expect(onSignedUp).toHaveBeenCalledOnce(), { timeout: 3000 })
    expect(onSignedUp.mock.calls[0]?.[0]).toMatchObject({ user: { nickname: '새내기' } })
  })

  it('shows the duplicate email error on the email field', async () => {
    render(<SignupScreen onBack={() => {}} onSignedUp={() => {}} />)
    await fill(MOCK_ACCOUNT.email)
    await agree()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    await vi.waitFor(
      () =>
        expect(screen.getByLabelText('이메일')).toHaveAccessibleDescription(
          '이미 가입된 이메일이에요.',
        ),
      { timeout: 3000 },
    )
  })

  it('checks consent only after 확인 in the terms sheet, unchecks right away', async () => {
    render(<SignupScreen onBack={() => {}} onSignedUp={() => {}} />)
    const box = screen.getByRole('checkbox', { name: /개인정보 수집·이용 동의/ })
    await userEvent.click(box)
    await screen.findByRole('dialog', { name: '개인정보 수집·이용 동의' })
    expect(box).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(box).not.toBeChecked()
    await agree()
    expect(box).toBeChecked()
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(box)
    expect(box).not.toBeChecked()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
