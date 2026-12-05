import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConsultScreen } from './ConsultScreen'

it('shows the consult tab as coming soon and goes back home', async () => {
  const onHome = vi.fn()
  render(<ConsultScreen onHome={onHome} onNew={vi.fn()} />)
  expect(screen.getByText('전문가 상담은 준비 중이에요')).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
  expect(within(nav).getByRole('button', { name: '상담' })).toHaveAttribute('aria-current', 'page')
  await userEvent.click(within(nav).getByRole('button', { name: '홈' }))
  expect(onHome).toHaveBeenCalledOnce()
})
