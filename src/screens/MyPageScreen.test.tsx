import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ComingSoonScreen } from './ComingSoonScreen'
import { AuthError } from '../api/auth'
import { MyPageScreen } from './MyPageScreen'

it('shows the nickname and logs out from my page', async () => {
  const onLogout = vi.fn()
  render(
    <MyPageScreen
      nickname="석현"
      onLogout={onLogout}
      onWithdraw={vi.fn()}
      onSelect={vi.fn()}
      onNew={vi.fn()}
    />,
  )
  expect(screen.getByRole('heading', { name: '석현님' })).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
  expect(within(nav).getByRole('button', { name: '마이페이지' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
  expect(onLogout).toHaveBeenCalledOnce()
})

it('withdraws after re-entering the password and shows a wrong password', async () => {
  const onWithdraw = vi
    .fn()
    .mockRejectedValueOnce(new AuthError('INVALID_CREDENTIALS', '비밀번호가 맞지 않아요.'))
    .mockResolvedValueOnce(undefined)
  render(
    <MyPageScreen
      nickname="석현"
      onLogout={vi.fn()}
      onWithdraw={onWithdraw}
      onSelect={vi.fn()}
      onNew={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
  expect(screen.getByText(/체크리스트 확인 기록/)).toBeInTheDocument()
  const submit = screen.getByRole('button', { name: '탈퇴하기' })
  expect(submit).toBeDisabled()
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'wrong-pass')
  await userEvent.click(submit)
  expect(onWithdraw).toHaveBeenCalledWith('wrong-pass')
  expect(await screen.findByText('비밀번호가 맞지 않아요.')).toBeInTheDocument()
  const field = screen.getByLabelText('비밀번호 확인')
  await userEvent.clear(field)
  await userEvent.type(field, 'right-pass')
  await userEvent.click(screen.getByRole('button', { name: '탈퇴하기' }))
  expect(onWithdraw).toHaveBeenLastCalledWith('right-pass')
})

it('shows a coming-soon tab and goes back home', async () => {
  const onSelect = vi.fn()
  render(
    <ComingSoonScreen
      active="consult"
      icon="chat"
      heading="전문가 상담은 준비 중이에요"
      description="전문가에게 물어볼 수 있게 준비하고 있어요."
      onSelect={onSelect}
      onNew={vi.fn()}
    />,
  )
  expect(screen.getByRole('heading', { name: '전문가 상담은 준비 중이에요' })).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
  expect(within(nav).getByRole('button', { name: '상담' })).toHaveAttribute('aria-current', 'page')
  await userEvent.click(within(nav).getByRole('button', { name: '홈' }))
  expect(onSelect).toHaveBeenCalledWith('home')
})
