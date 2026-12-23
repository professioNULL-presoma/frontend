import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MaskingSheet } from './MaskingSheet'
import { readRegistry, writeRegistry } from '../masking/pdf'

vi.mock('../masking/pdf', () => ({ readRegistry: vi.fn(), writeRegistry: vi.fn() }))
const original = new File(['TESTMASK'], 'synthetic.pdf', { type: 'application/pdf' })

afterEach(() => vi.unstubAllGlobals())

it('requires per-page review and only offers the sanitized registry as a local download', async () => {
  const user = userEvent.setup()
  const finish = vi.fn()
  const masked = new File(['redacted'], 'masked.pdf', { type: 'application/pdf' })
  vi.mocked(readRegistry).mockResolvedValueOnce([['[갑구]'], ['[을구]']])
  vi.mocked(writeRegistry).mockResolvedValueOnce(masked)
  const create = vi.fn(() => 'blob:masked')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    },
  )
  const view = render(<MaskingSheet files={[original]} finish={finish} />)
  await user.click(screen.getByRole('button', { name: '등기부 항목 확인하기' }))
  await screen.findByText('[갑구]')
  const checkbox = screen.getByRole('checkbox', { name: '개인정보가 없는지 확인했어요' })
  const next = screen.getByRole('button', { name: '다음 쪽 확인하기' })
  expect(next).toBeDisabled()
  await user.click(checkbox)
  await user.click(next)
  await screen.findByText('[을구]')
  expect(checkbox).not.toBeInTheDocument()
  const second = screen.getByRole('checkbox', { name: '개인정보가 없는지 확인했어요' })
  expect(second).not.toBeChecked()
  expect(finish).not.toHaveBeenCalled()
  const save = screen.getByRole('button', { name: '등기부 사본 만들기' })
  expect(save).toBeDisabled()
  await user.click(second)
  await user.click(save)
  const link = await screen.findByRole('link', { name: '가린 등기부 PDF 저장' })
  expect(create).toHaveBeenCalledWith(masked)
  expect(link).toHaveAttribute('download', masked.name)
  expect(link).toHaveAttribute('href', 'blob:masked')
  expect(finish).not.toHaveBeenCalled()
  expect(writeRegistry).toHaveBeenCalledWith([['[갑구]'], ['[을구]']])
  await user.click(screen.getByRole('button', { name: '계약서 선택으로 돌아가기' }))
  expect(finish).toHaveBeenCalledWith('reset')
  view.unmount()
  expect(revoke).toHaveBeenCalledWith('blob:masked')
})

it('blocks unrecognized PDFs and discards library error details', async () => {
  const user = userEvent.setup()
  const finish = vi.fn()
  vi.mocked(readRegistry).mockRejectedValueOnce(new Error('TESTMASK'))
  render(<MaskingSheet files={[original]} finish={finish} />)
  await user.click(screen.getByRole('button', { name: '등기부 항목 확인하기' }))
  expect(await screen.findByRole('alert')).not.toHaveTextContent('TESTMASK')
  expect(screen.queryByRole('button', { name: '가린 파일 올리기' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '파일 다시 선택하기' }))
  expect(finish).toHaveBeenCalledWith('reset')
})
