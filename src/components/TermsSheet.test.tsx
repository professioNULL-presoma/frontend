import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as consents from '../api/consents'
import { ApiError } from '../api/client'
import { TermsSheet } from './TermsSheet'

describe('TermsSheet', () => {
  it('loads the document and agrees from the sheet', async () => {
    const onAgree = vi.fn()
    render(<TermsSheet type="SIGNUP_PRIVACY" onClose={() => {}} onAgree={onAgree} />)
    expect(
      await screen.findByRole('dialog', { name: '개인정보 수집·이용 동의' }),
    ).toHaveTextContent('수집 항목')
    await userEvent.click(screen.getByRole('button', { name: '동의하기' }))
    expect(onAgree).toHaveBeenCalledWith(
      expect.objectContaining({ documentType: 'SIGNUP_PRIVACY' }),
    )
  })

  it('offers login instead of consent when the contract token has expired', async () => {
    const onLoginRequired = vi.fn()
    const lookup = vi
      .spyOn(consents, 'getConsentDocument')
      .mockRejectedValue(new ApiError(401, 'expired'))
    try {
      render(
        <TermsSheet
          type="CONTRACT_PROCESSING"
          accessToken="expired-token"
          onClose={() => {}}
          onAgree={vi.fn()}
          onLoginRequired={onLoginRequired}
        />,
      )
      expect(await screen.findByRole('alert')).toHaveTextContent('다시 로그인')
      expect(lookup).toHaveBeenCalledWith('CONTRACT_PROCESSING', 'expired-token')
      expect(screen.queryByRole('button', { name: '동의하기' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: '다시 로그인하기' }))
      expect(onLoginRequired).toHaveBeenCalledOnce()
    } finally {
      lookup.mockRestore()
    }
  })

  it('renders nothing when closed', () => {
    render(<TermsSheet type={null} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
