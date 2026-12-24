import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ComingSoonScreen } from './ComingSoonScreen'
import { MyPageScreen } from './MyPageScreen'

it('shows the nickname and logs out from my page', async () => {
  const onLogout = vi.fn()
  render(<MyPageScreen nickname="석현" onLogout={onLogout} onSelect={vi.fn()} onNew={vi.fn()} />)
  expect(screen.getByRole('heading', { name: '석현님' })).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
  expect(within(nav).getByRole('button', { name: '마이페이지' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
  expect(onLogout).toHaveBeenCalledOnce()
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
