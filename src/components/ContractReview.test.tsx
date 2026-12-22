import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createScanner, type Detection } from '../masking/ocr'
import {
  buildDocument,
  encodePage,
  openPages,
  renderPreview,
  textTokens,
  type PageSource,
} from '../masking/pages'
import { ContractReview } from './ContractReview'

vi.mock('../masking/pages', () => ({
  openPages: vi.fn(),
  encodePage: vi.fn(),
  buildDocument: vi.fn(),
  renderPreview: vi.fn(),
  textTokens: vi.fn(),
}))
vi.mock('../masking/ocr', () => ({ createScanner: vi.fn() }))

const button = (name: string) => screen.getByRole('button', { name })
const checkbox = () => screen.findByRole('checkbox')
const preview = () => screen.findByRole('region', { name: '전송할 사본' })
const notice = /서명과 도장은 꼭 직접 확인해 주세요.*가린 곳 수정/
const canvas = () => document.createElement('canvas')
const detected: Detection = {
  regions: [{ kind: 'phone', x: 0.1, y: 0.2, width: 0.3, height: 0.1 }],
}

function setup(count = 1) {
  vi.resetAllMocks()
  const user = userEvent.setup()
  const original = new File(['TESTMASK'], 'synthetic.pdf', { type: 'application/pdf' })
  const copy = new File(['copy'], 'masked-document.pdf', { type: 'application/pdf' })
  const finish = vi.fn<(files: File[] | null | 'reset') => void>()
  const source = {
    count,
    render: vi.fn<PageSource['render']>().mockImplementation(async () => canvas()),
    close: vi.fn(),
  }
  const scanner = {
    scan: vi.fn<ReturnType<typeof createScanner>['scan']>().mockResolvedValue(detected),
    close: vi.fn(),
  }
  vi.mocked(openPages).mockResolvedValue(source)
  vi.mocked(textTokens).mockReturnValue([])
  vi.mocked(createScanner).mockReturnValue(scanner)
  vi.mocked(encodePage).mockImplementation(async () => new Blob(['masked']))
  vi.mocked(buildDocument).mockResolvedValue(copy)
  vi.mocked(renderPreview).mockImplementation(async () => canvas())
  const open = () => render(<ContractReview files={[original]} finish={finish} />)
  const confirm = async (name = '전송 전 미리보기') => {
    await user.click(await checkbox())
    await user.click(button(name))
  }
  return { user, open, confirm, scanner, source, finish, copy }
}

it('invalidates page approval while drawing, on a completed edit, on removal and on undo', async () => {
  const { user, open, finish } = setup(2)
  open()
  const check = await checkbox()
  const next = button('다음 쪽 확인하기')
  expect(next).toBeDisabled()
  await user.click(check)
  expect(next).toBeEnabled()
  button('가릴 영역 시작점 선택').focus()
  await user.keyboard('{Enter}')
  expect(check).toBeDisabled()
  expect(next).toBeDisabled()
  await user.keyboard('{ArrowRight}{ArrowDown}{Enter}')
  expect(check).not.toBeChecked()
  expect(check).toBeEnabled()
  expect(next).toBeDisabled()
  await user.click(check)
  await user.selectOptions(screen.getByRole('combobox'), '0')
  await user.click(button('가리기 해제'))
  expect(check).not.toBeChecked()
  await user.click(check)
  await user.click(button('한 단계 되돌리기'))
  expect(next).toBeDisabled()
  expect(encodePage).not.toHaveBeenCalled()
  expect(finish).not.toHaveBeenCalled()
})

it('cancels only the pending corner on Escape after Tab and closes the sheet on the next Escape', async () => {
  const { user, open, finish } = setup()
  open()
  const check = await checkbox()
  const area = button('가릴 영역 시작점 선택')
  area.focus()
  await user.keyboard('{Enter}{ArrowRight}{ArrowDown}{Enter}')
  await user.keyboard('{ArrowLeft}{Enter}{Tab}')
  expect(button('선택 취소')).toHaveFocus()
  expect(check).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(finish).not.toHaveBeenCalled()
  expect(area).toHaveFocus()
  expect(check).toBeEnabled()
  expect(check).not.toBeChecked()
  expect(button('2번 직접 가린 곳 위치 보기')).toBeInTheDocument()
  expect(button('전송 전 미리보기')).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(finish.mock.calls).toEqual([[null]])
  expect(encodePage).not.toHaveBeenCalled()
})

it('requires each page to be approved, then previews the generated file before returning that exact copy', async () => {
  const { user, open, confirm, copy, finish } = setup(2)
  const images = [new Blob(['A']), new Blob(['B'])]
  vi.mocked(encodePage).mockResolvedValueOnce(images[0]!).mockResolvedValueOnce(images[1]!)
  const first = canvas()
  const second = canvas()
  let resolveLast!: (page: HTMLCanvasElement) => void
  vi.mocked(renderPreview)
    .mockResolvedValueOnce(first)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLast = resolve
      }),
    )
  open()
  await confirm('다음 쪽 확인하기')
  expect(await checkbox()).not.toBeChecked()
  expect(button('전송 전 미리보기')).toBeDisabled()
  expect(buildDocument).not.toHaveBeenCalled()
  await confirm()
  expect(await preview()).toContainElement(first)
  expect(await preview()).toHaveAccessibleDescription(notice)
  expect(button('다음 쪽 보기')).toHaveAccessibleDescription(notice)
  expect(buildDocument).toHaveBeenCalledWith(images, true)
  expect(vi.mocked(renderPreview).mock.calls[0]![0]).toBe(copy)
  expect(renderPreview).toHaveBeenCalledWith(copy, 0)
  expect(screen.queryByRole('button', { name: '가린 파일 올리기' })).toBeNull()
  await user.click(button('다음 쪽 보기'))
  expect(renderPreview).toHaveBeenLastCalledWith(copy, 1)
  expect(button('가린 파일 올리기')).toBeDisabled()
  expect(button('가린 파일 올리기')).not.toHaveAttribute('aria-describedby')
  await act(async () => resolveLast(second))
  expect(await preview()).toContainElement(second)
  expect(await preview()).toHaveAccessibleDescription(notice)
  expect(button('가린 파일 올리기')).toHaveAccessibleDescription(notice)
  expect(finish).not.toHaveBeenCalled()
  await user.click(button('가린 파일 올리기'))
  expect(finish).toHaveBeenCalledTimes(1)
  expect(finish.mock.calls[0]![0]?.[0]).toBe(copy)
})

it('restores the editable draft from preview and replaces the previous copy after reapproval', async () => {
  const { user, open, confirm, finish, scanner, copy } = setup()
  const changed = new File(['edited'], 'masked-document.pdf', { type: 'application/pdf' })
  vi.mocked(buildDocument).mockResolvedValueOnce(copy).mockResolvedValueOnce(changed)
  open()
  await confirm()
  await preview()
  await user.click(button('가린 곳 수정'))
  expect(await checkbox()).not.toBeChecked()
  expect(button('전송 전 미리보기')).toBeDisabled()
  expect(scanner.scan).toHaveBeenCalledTimes(1)
  button('가릴 영역 시작점 선택').focus()
  await user.keyboard('{Enter}{ArrowRight}{ArrowDown}{Enter}')
  await confirm()
  expect(await preview()).toHaveAccessibleDescription(notice)
  expect(encodePage).toHaveBeenLastCalledWith(
    expect.any(HTMLCanvasElement),
    [...detected.regions, expect.objectContaining({ kind: 'manual' })],
    true,
  )
  expect(vi.mocked(renderPreview).mock.lastCall![0]).toBe(changed)
  expect(finish).not.toHaveBeenCalled()
  await user.click(button('가린 파일 올리기'))
  expect(finish.mock.calls[0]![0]?.[0]).toBe(changed)
})

it.each(['render', 'scan', 'encode', 'build', 'preview'])(
  'blocks transmission on %s failure and hides library errors',
  async (stage) => {
    const { user, open, source, scanner, finish, confirm } = setup()
    const error = new Error('TESTMASK')
    if (stage === 'render') source.render.mockRejectedValueOnce(error)
    if (stage === 'scan') scanner.scan.mockRejectedValueOnce(error)
    if (stage === 'encode') vi.mocked(encodePage).mockRejectedValueOnce(error)
    if (stage === 'build') vi.mocked(buildDocument).mockRejectedValueOnce(error)
    if (stage === 'preview') vi.mocked(renderPreview).mockRejectedValueOnce(error)
    open()
    if (stage !== 'render' && stage !== 'scan') await confirm()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('전송하지 않았어요')
    expect(alert).not.toHaveTextContent('TESTMASK')
    expect(screen.queryByRole('button', { name: '가린 파일 올리기' })).toBeNull()
    expect(finish).not.toHaveBeenCalled()
    await user.click(button('파일 다시 선택하기'))
    expect(finish).toHaveBeenCalledWith('reset')
  },
)

it('shows the OCR fallback warning and requires explicit manual review even when nothing was detected', async () => {
  const { user, open, scanner, finish } = setup()
  const warning = '자동 인식을 마치지 못했어요. 모든 개인정보를 직접 확인하고 가려 주세요.'
  scanner.scan.mockResolvedValueOnce({ regions: [], warning })
  open()
  expect(await screen.findByText(warning)).toBeVisible()
  expect(screen.getByRole('checkbox', { name: '이 쪽에 가릴 개인정보가 없어요' })).not.toBeChecked()
  expect(button('전송 전 미리보기')).toBeDisabled()
  expect(encodePage).not.toHaveBeenCalled()
  await user.click(button('닫기'))
  expect(finish).toHaveBeenCalledWith(null)
})

it('closes the scanner and page source when cancelled during OCR, ignoring late results', async () => {
  const { user, open, scanner, source, finish } = setup()
  let complete!: (result: Detection) => void
  scanner.scan.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve
    }),
  )
  const { unmount } = open()
  await waitFor(() => expect(scanner.scan).toHaveBeenCalledOnce())
  await user.click(button('닫기'))
  unmount()
  expect(source.close).toHaveBeenCalledOnce()
  expect(scanner.close).toHaveBeenCalledOnce()
  await act(async () => complete(detected))
  expect(finish.mock.calls).toEqual([[null]])
  expect(encodePage).not.toHaveBeenCalled()
  expect(buildDocument).not.toHaveBeenCalled()
})
