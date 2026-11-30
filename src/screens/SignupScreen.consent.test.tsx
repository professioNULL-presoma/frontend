import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { signup } from '../api/auth'
import { getConsentDocument, type ConsentDocument } from '../api/consents'
import { SignupScreen } from './SignupScreen'

// 약관 조회와 가입 요청을 가짜로 바꿔서 "어떤 약관 id를 보냈는지"를 본다
vi.mock('../api/consents', () => ({ getConsentDocument: vi.fn() }))
vi.mock('../api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/auth')>()),
  signup: vi.fn(),
}))

const doc = (id: string, version: string): ConsentDocument => ({
  id,
  documentType: 'SIGNUP_PRIVACY',
  version,
  title: '개인정보 수집·이용 동의',
  content: '본문',
  isRequired: true,
  effectiveAt: '2026-12-09T00:00:00+09:00',
})

const fillAndAgree = async () => {
  await userEvent.type(screen.getByLabelText('이메일'), 'new@jipsa.kr')
  await userEvent.type(screen.getByLabelText('비밀번호'), 'abcd1234')
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'abcd1234')
  await userEvent.type(screen.getByLabelText('닉네임'), '새내기')
  await userEvent.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용 동의/ }))
  await userEvent.click(await screen.findByRole('button', { name: '확인' }))
}

describe('SignupScreen consent document id', () => {
  beforeEach(() => vi.mocked(signup).mockReset())

  it('sends the id of the version the user confirmed, even if a newer one appears later', async () => {
    const lookup = vi.mocked(getConsentDocument)
    lookup.mockResolvedValueOnce(doc('doc-v1', 'v1')).mockResolvedValue(doc('doc-v2', 'v2'))
    vi.mocked(signup).mockResolvedValue({ accessToken: 't', user: { nickname: '새내기' } })
    const onSignedUp = vi.fn()
    render(<SignupScreen onBack={() => {}} onSignedUp={onSignedUp} />)

    await fillAndAgree()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))

    await vi.waitFor(() => expect(onSignedUp).toHaveBeenCalledOnce())
    expect(vi.mocked(signup).mock.calls[0]?.[0]).toMatchObject({
      agreedConsentDocumentIds: ['doc-v1'],
    })
    // 가입 버튼을 누를 때 약관을 다시 조회하지 않는다
    expect(lookup).toHaveBeenCalledTimes(1)
  })
})
