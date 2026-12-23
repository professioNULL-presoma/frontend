import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Region } from '../masking/detect'
import { PhotoMask } from './PhotoMask'

const auto: Region = { x: 0.125, y: 0.25, width: 0.25, height: 0.125, kind: 'phone' }
const button = (name: string) => screen.getByRole('button', { name })
const tap = (target: HTMLElement, x: number, y: number) =>
  fireEvent.click(target, { detail: 1, clientX: x, clientY: y })

function setup(initial: Region[] = [auto]) {
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 200
  const onChange = vi.fn()
  const onDrawing = vi.fn()
  function Editor({ disabled = false }: { disabled?: boolean }) {
    const [regions, setRegions] = useState(initial)
    return (
      <PhotoMask
        canvas={canvas}
        regions={regions}
        onChange={(next) => {
          setRegions(next)
          onChange(next)
        }}
        onDrawing={onDrawing}
        disabled={disabled}
      />
    )
  }
  const view = render(<Editor />)
  const area = button('가릴 영역 시작점 선택')
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 400, 200))
  return {
    area,
    onChange,
    onDrawing,
    canvas,
    ...view,
    disable: () => view.rerender(<Editor disabled />),
  }
}

it('selects a detected area without revealing it, removes only on request and supports undo', async () => {
  const user = userEvent.setup()
  const other: Region = { ...auto, kind: 'id', y: 0.75 }
  const { area, onChange, onDrawing, canvas, unmount } = setup([auto, other])
  expect(area).toContainElement(canvas)
  expect(area.querySelector('.photo-mask__cover')).toHaveStyle({
    left: '12.5%',
    top: '25%',
    width: '25%',
    height: '12.5%',
  })
  const picker = screen.getByRole('combobox', { name: '가린 곳 선택' })
  tap(area, 100, 80)
  expect(picker).toHaveDisplayValue('1. 전화번호')
  await user.click(button('선택 취소'))
  expect(onChange).not.toHaveBeenCalled()
  expect(onDrawing).not.toHaveBeenCalled()
  await user.selectOptions(picker, '1')
  expect(picker).toHaveDisplayValue('2. 주민등록번호')
  await user.click(button('가리기 해제'))
  expect(onChange).toHaveBeenLastCalledWith([auto])
  await user.click(button('한 단계 되돌리기'))
  expect(onChange).toHaveBeenLastCalledWith([auto, other])
  expect(button('한 단계 되돌리기')).toBeDisabled()
  unmount()
  expect(canvas.parentElement).toBeNull()
})

it('navigates the desktop list without changing masks, cancels selection and undoes removal', async () => {
  const user = userEvent.setup()
  const { area, onChange } = setup([auto, { ...auto, kind: 'name', y: 0.75 }])
  const list = screen.getByRole('complementary', { name: '가린 영역 확인' })
  const name = button('2번 이름 위치 보기')
  expect(list).toContainElement(name)
  await user.click(name)
  expect(name).toHaveAttribute('aria-pressed', 'true')
  expect(area.querySelector('.photo-mask__cover--selected')).toHaveStyle({ top: '75%' })
  await user.keyboard('{Escape}')
  expect(name).toHaveAttribute('aria-pressed', 'false')
  expect(onChange).not.toHaveBeenCalled()
  await user.click(name)
  await user.click(button('가리기 해제'))
  expect(onChange).toHaveBeenCalledWith([auto])
  await user.click(button('한 단계 되돌리기'))
  expect(button('2번 이름 위치 보기')).toBeEnabled()
})

it('keeps the selected mask when Escape is pressed on a selection action', async () => {
  const user = userEvent.setup()
  const { area, onChange } = setup()
  const item = button('1번 전화번호 위치 보기')
  await user.click(item)
  button('가리기 해제').focus()
  await user.keyboard('{Escape}')
  expect(item).toHaveAttribute('aria-pressed', 'false')
  expect(area).toHaveFocus()
  expect(onChange).not.toHaveBeenCalled()
})

it('normalizes opposite corners after zoom and scroll, keeping the automatic regions', async () => {
  const user = userEvent.setup()
  const { area, onChange, onDrawing } = setup()
  await user.click(button('문서 확대'))
  expect(area).toHaveStyle({ width: '150%' })
  vi.mocked(area.getBoundingClientRect).mockReturnValue(new DOMRect(-50, -20, 600, 300))
  tap(area, 400, 205)
  expect(onDrawing).toHaveBeenLastCalledWith(true)
  expect(button('반대쪽 모서리 선택')).toBeEnabled()
  tap(area, 250, 205)
  expect(onChange).not.toHaveBeenCalled()
  expect(onDrawing).toHaveBeenCalledTimes(1)
  tap(area, 250, 130)
  expect(onDrawing).toHaveBeenLastCalledWith(false)
  expect(onChange).toHaveBeenLastCalledWith([
    auto,
    { x: 0.5, y: 0.5, width: 0.25, height: 0.25, kind: 'manual' },
  ])
  await user.click(button('한 단계 되돌리기'))
  expect(onChange).toHaveBeenLastCalledWith([auto])
  await user.click(button('원래 크기로 보기'))
  expect(button('문서 축소')).toBeDisabled()
})

it('keeps an unfinished selection pending until cancelled or completed with the keyboard', async () => {
  const user = userEvent.setup()
  const { area, onChange, onDrawing } = setup([])
  area.focus()
  await user.keyboard('{Enter}{ArrowRight}{Escape}')
  expect(onDrawing.mock.calls).toEqual([[true], [false]])
  expect(onChange).not.toHaveBeenCalled()
  await user.keyboard('{Enter}{ArrowRight}{ArrowDown}{Enter}')
  expect(onDrawing.mock.calls).toEqual([[true], [false], [true], [false]])
  expect(onChange.mock.lastCall![0][0]).toMatchObject({ kind: 'manual', x: 0.5, y: 0.5 })
  expect(onChange.mock.lastCall![0][0].width).toBeCloseTo(0.01)
  expect(onChange.mock.lastCall![0][0].height).toBeCloseTo(0.01)
})

it('cancels incomplete taps and locks editing during export', async () => {
  const user = userEvent.setup()
  const { area, onChange, onDrawing, disable } = setup()
  tap(area, 250, 150)
  expect(screen.getByRole('combobox')).toBeDisabled()
  await user.click(button('선택 취소'))
  expect(onDrawing.mock.calls).toEqual([[true], [false]])
  tap(area, 100, 80)
  disable()
  expect(button('가리기 해제')).toBeDisabled()
  expect(screen.getByRole('combobox')).toBeDisabled()
  expect(button('문서 확대')).toBeDisabled()
  expect(area).toBeDisabled()
  expect(onChange).not.toHaveBeenCalled()
})

it('scrolls with a mouse drag without adding a corner on release', () => {
  const { area, onDrawing, onChange } = setup([])
  const viewport = area.parentElement!
  Object.defineProperty(viewport, 'scrollWidth', { value: 800 })
  const pressed = { pointerType: 'mouse', button: 0, buttons: 1 }
  fireEvent.pointerDown(area, { ...pressed, clientX: 240, clientY: 180 })
  fireEvent.pointerMove(area, { ...pressed, clientX: 140, clientY: 160 })
  fireEvent.pointerUp(area, { pointerType: 'mouse', button: 0, clientX: 140, clientY: 160 })
  tap(area, 140, 160)
  expect(viewport.scrollLeft).toBe(100)
  expect(viewport.scrollTop).toBe(20)
  expect(onDrawing).not.toHaveBeenCalled()
  expect(onChange).not.toHaveBeenCalled()
})
