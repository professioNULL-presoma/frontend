import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CheckError, type CheckInput } from '../api/checks'
import { RegistryUploadScreen } from './RegistryUploadScreen'

const input: CheckInput = {
  address: '부산광역시 가상구 테스트로 102 301호',
  deposit: 100_000_000,
  monthlyRent: 0,
  contractDate: '2026-12-20',
  otherDeposits: null,
  userChecks: {
    contract_party: null,
    deposit_account: null,
    tax_arrears: null,
    landlord_hug_list: null,
  },
}

const pdf = () => new File(['x'], 'registry.pdf', { type: 'application/pdf' })

const setup = (over: Partial<Parameters<typeof RegistryUploadScreen>[0]> = {}) => {
  const props = {
    input,
    accessToken: 't',
    maskRegistry: vi.fn(async (file: File) => ({ file, maskedCount: 3 })),
    onBack: vi.fn(),
    onRestart: vi.fn(),
    onLoginRequired: vi.fn(),
    onSubmit: vi.fn().mockResolvedValue(undefined),
    ...over,
  }
  render(<RegistryUploadScreen {...props} />)
  return props
}

const agree = async () => {
  await userEvent.click(screen.getByRole('checkbox', { name: /등기부 처리 동의/ }))
  await userEvent.click(await screen.findByRole('button', { name: '동의하기' }))
}

describe('RegistryUploadScreen', () => {
  it('가린 PDF와 동의가 있어야 올린다', async () => {
    const p = setup()
    const cta = screen.getByRole('button', { name: '상세 확인하기' })
    expect(cta).toBeDisabled()
    await userEvent.upload(screen.getByTestId('registry-input'), pdf())
    expect(await screen.findByText('개인정보 3곳을 가렸어요')).toBeInTheDocument()
    expect(cta).toBeDisabled()
    await agree()
    expect(cta).toBeEnabled()
    await userEvent.click(cta)
    expect(p.onSubmit).toHaveBeenCalledWith(expect.any(File), expect.any(String))
  })

  it('PDF가 아니면 받지 않는다', async () => {
    const p = setup()
    const png = new File(['x'], 'a.png', { type: 'image/png' })
    await userEvent.upload(screen.getByTestId('registry-input'), png, { applyAccept: false })
    expect(screen.getByRole('alert')).toHaveTextContent('PDF 파일만 올릴 수 있어요.')
    expect(p.maskRegistry).not.toHaveBeenCalled()
  })

  it('409면 다시 동의를 받는다', async () => {
    setup({
      onSubmit: vi
        .fn()
        .mockRejectedValue(new CheckError('CONSENT', '동의 내용이 바뀌었어요.', 409)),
    })
    await userEvent.upload(screen.getByTestId('registry-input'), pdf())
    await screen.findByText('개인정보 3곳을 가렸어요')
    await agree()
    await userEvent.click(screen.getByRole('button', { name: '상세 확인하기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('동의 내용이 바뀌었어요.')
    expect(screen.getByRole('checkbox', { name: /등기부 처리 동의/ })).not.toBeChecked()
  })

  it('1단계 입력값이 없으면 다시 입력하게 한다', async () => {
    const p = setup({ input: null })
    await userEvent.click(screen.getByRole('button', { name: '다시 입력하기' }))
    expect(p.onRestart).toHaveBeenCalled()
  })
})
