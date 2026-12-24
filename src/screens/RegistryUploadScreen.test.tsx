import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CheckError, type CheckInput } from '../api/checks'
import { readRegistry, writeRegistry } from '../masking/pdf'
import { RegistryUploadScreen } from './RegistryUploadScreen'

vi.mock('../masking/pdf', () => ({ readRegistry: vi.fn(), writeRegistry: vi.fn() }))
beforeEach(() => vi.clearAllMocks())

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
const copy = new File(['redacted'], 'masked-registry.pdf', { type: 'application/pdf' })

/** PDF를 고르고 등기 항목 확인 시트에서 한 쪽을 확인해 사본을 만든다 */
const pickAndReview = async (file = pdf()) => {
  vi.mocked(readRegistry).mockResolvedValueOnce([['【갑구】', '1 소유권보존']])
  vi.mocked(writeRegistry).mockResolvedValueOnce(copy)
  await userEvent.upload(screen.getByTestId('registry-input'), file)
  await screen.findByText('1 소유권보존')
  await userEvent.click(screen.getByRole('checkbox', { name: '개인정보가 없는지 확인했어요' }))
  await userEvent.click(screen.getByRole('button', { name: '등기부 사본 만들기' }))
  await screen.findByText('확인한 등기 항목만 새 PDF로 담았어요')
}

const setup = (over: Partial<Parameters<typeof RegistryUploadScreen>[0]> = {}) => {
  const props = {
    input,
    accessToken: 't',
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
  it('등기 항목만 담은 사본과 동의가 있어야 올리고, 원본은 올리지 않는다', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    setup({ onSubmit })
    const original = pdf()
    const cta = screen.getByRole('button', { name: '상세 확인하기' })
    expect(cta).toBeDisabled()
    await pickAndReview(original)
    expect(readRegistry).toHaveBeenCalledWith(original)
    expect(screen.getByText('registry.pdf')).toBeInTheDocument()
    expect(cta).toBeDisabled()
    await agree()
    expect(cta).toBeEnabled()
    await userEvent.click(cta)
    expect(onSubmit).toHaveBeenCalledWith(copy, expect.any(String))
    expect(onSubmit.mock.calls[0]?.[0]).not.toBe(original)
  })

  it('등기부를 읽지 못하면 다시 고르게 하고 버튼을 켜지 않는다', async () => {
    setup()
    vi.mocked(readRegistry).mockRejectedValueOnce(new Error('unsupported registry'))
    await userEvent.upload(screen.getByTestId('registry-input'), pdf())
    await userEvent.click(await screen.findByRole('button', { name: '파일 다시 선택하기' }))
    expect(screen.getByRole('alert')).toHaveTextContent('등기 내용을 확인할 수 없어요.')
    expect(screen.getByRole('button', { name: 'PDF 고르기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '상세 확인하기' })).toBeDisabled()
  })

  it('PDF가 아니면 받지 않는다', async () => {
    setup()
    const png = new File(['x'], 'a.png', { type: 'image/png' })
    await userEvent.upload(screen.getByTestId('registry-input'), png, { applyAccept: false })
    expect(screen.getByRole('alert')).toHaveTextContent('PDF 파일만 올릴 수 있어요.')
    expect(readRegistry).not.toHaveBeenCalled()
  })

  it('409면 다시 동의를 받는다', async () => {
    setup({
      onSubmit: vi
        .fn()
        .mockRejectedValue(new CheckError('CONSENT', '동의 내용이 바뀌었어요.', 409)),
    })
    await pickAndReview()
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
