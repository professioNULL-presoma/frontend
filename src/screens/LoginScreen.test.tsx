import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MOCK_ACCOUNT } from '../api/auth'
import { LoginScreen } from './LoginScreen'

const fill = async (email: string, password: string) => {
  if (email) await userEvent.type(screen.getByLabelText('이메일'), email)
  if (password) await userEvent.type(screen.getByLabelText('비밀번호'), password)
}

describe('LoginScreen', () => {
  it('keeps the button off until both fields are filled', async () => {
    render(<LoginScreen onLoggedIn={() => {}} />)
    const button = screen.getByRole('button', { name: '로그인' })
    expect(button).toBeDisabled()
    await fill(MOCK_ACCOUNT.email, '')
    expect(button).toBeDisabled()
    await fill('', 'x')
    expect(button).toBeEnabled()
  })

  it('marks a wrong email when leaving the field, and blocks login', async () => {
    const onLoggedIn = vi.fn()
    render(<LoginScreen onLoggedIn={onLoggedIn} />)
    await fill('not-an-email', '')
    await userEvent.tab()
    const email = screen.getByLabelText('이메일')
    expect(email).toHaveAccessibleDescription('이메일 형식이 맞지 않아요')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    await fill('', 'whatever1')
    await userEvent.click(screen.getByRole('button', { name: '로그인' }))
    expect(onLoggedIn).not.toHaveBeenCalled()
    // 고치면 바로 빨간 줄이 사라진다
    await userEvent.clear(email)
    await userEvent.type(email, 'ok@jipsa.kr')
    expect(email).not.toHaveAttribute('aria-invalid')
  })

  it('does not mark an empty field when leaving it', async () => {
    render(<LoginScreen onLoggedIn={() => {}} />)
    await userEvent.click(screen.getByLabelText('이메일'))
    await userEvent.tab()
    expect(screen.getByLabelText('이메일')).not.toHaveAttribute('aria-invalid')
  })

  it('logs in with the example account (Enter submits)', async () => {
    const onLoggedIn = vi.fn()
    render(<LoginScreen onLoggedIn={onLoggedIn} />)
    await fill(MOCK_ACCOUNT.email, `${MOCK_ACCOUNT.password}{Enter}`)
    expect(await screen.findByRole('button', { name: '로그인 중…' })).toBeDisabled()
    await vi.waitFor(() => expect(onLoggedIn).toHaveBeenCalledOnce())
    expect(onLoggedIn.mock.calls[0]?.[0]).toMatchObject({ accessToken: 'mock-token' })
  })

  it('shows the server error for wrong credentials', async () => {
    render(<LoginScreen onLoggedIn={() => {}} />)
    await fill(MOCK_ACCOUNT.email, 'wrong-password')
    await userEvent.click(screen.getByRole('button', { name: '로그인' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이메일 또는 비밀번호가 맞지 않아요.',
    )
    expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled()
  })

  it('toggles password visibility', async () => {
    render(<LoginScreen onLoggedIn={() => {}} />)
    const pw = screen.getByLabelText('비밀번호')
    expect(pw).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 보기' }))
    expect(pw).toHaveAttribute('type', 'text')
  })
})
