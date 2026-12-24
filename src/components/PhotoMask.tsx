import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Region } from '../masking/detect'
import { Icon } from './Icon'
import './PhotoMask.css'

type Point = { x: number; y: number }
type Pan = Point & { left: number; top: number; moved: boolean }
type Props = {
  canvas: HTMLCanvasElement
  regions: readonly Region[]
  onChange: (regions: Region[]) => void
  onDrawing?: (active: boolean) => void
  disabled: boolean
  warning?: string
}

const labels: Record<Region['kind'], string> = {
  id: '주민등록번호',
  phone: '전화번호',
  name: '이름',
  address: '주소',
  account: '계좌번호',
  signature: '서명',
  seal: '도장',
  manual: '직접 가린 곳',
}
const clip = (n: number) => Math.max(0, Math.min(1, n))
const percent = (n: number) => n * 100 + '%'

// 전송할 이미지와 같이 시작점은 내리고 끝점은 올려서 가린다.
function bounds(r: Region, canvas: HTMLCanvasElement) {
  const left = Math.floor(r.x * canvas.width)
  const top = Math.floor(r.y * canvas.height)
  const right = Math.ceil((r.x + r.width) * canvas.width)
  const bottom = Math.ceil((r.y + r.height) * canvas.height)
  return {
    left: percent(left / canvas.width),
    top: percent(top / canvas.height),
    width: percent((right - left) / canvas.width),
    height: percent((bottom - top) / canvas.height),
  }
}

export function DocumentZoom({
  viewport,
  zoom,
  onZoom,
  disabled,
}: {
  viewport: RefObject<HTMLDivElement | null>
  zoom: number
  onZoom: (next: number) => void
  disabled?: boolean
}) {
  function magnify(next: number) {
    const box = viewport.current!
    const ratio = next / zoom
    const left = (box.scrollLeft + box.clientWidth / 2) * ratio
    const top = (box.scrollTop + box.clientHeight / 2) * ratio
    onZoom(next)
    requestAnimationFrame(() => {
      box.scrollLeft = left - box.clientWidth / 2
      box.scrollTop = top - box.clientHeight / 2
    })
  }

  return (
    <div className="review__zoom" role="group" aria-label="문서 크기">
      <button
        type="button"
        aria-label="문서 축소"
        disabled={disabled || zoom <= 1}
        onClick={() => magnify(zoom - 0.5)}
      >
        <Icon name="minus" size={17} strokeWidth={2} />
      </button>
      <button
        type="button"
        className="tabular t-label-s"
        aria-label="원래 크기로 보기"
        title="너비에 맞추기"
        disabled={disabled}
        onClick={() => magnify(1)}
      >
        {percent(zoom)}
      </button>
      <button
        type="button"
        aria-label="문서 확대"
        disabled={disabled || zoom >= 4}
        onClick={() => magnify(zoom + 0.5)}
      >
        <Icon name="plus" size={17} strokeWidth={2} />
      </button>
    </div>
  )
}

export function PhotoMask({ canvas, regions, onChange, onDrawing, disabled, warning }: Props) {
  const helpId = useId()
  const page = useRef<HTMLButtonElement>(null)
  const source = useRef<HTMLSpanElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const pointer = useRef<HTMLSpanElement>(null)
  const selectedItem = useRef<HTMLButtonElement>(null)
  const pan = useRef<Pan | null>(null)
  const [zoom, setZoom] = useState(1)
  const [selected, setSelected] = useState(-1)
  const [start, setStart] = useState<Point>()
  const [cursor, setCursor] = useState<Point>()
  const [hover, setHover] = useState<Point>()
  const [history, setHistory] = useState<Region[][]>([])
  const active = regions[selected]
  const end = cursor ?? hover

  // 원본 픽셀은 바꾸지 않고, 큰 문서도 별도의 캔버스 복사 없이 표시한다.
  useLayoutEffect(() => {
    source.current!.append(canvas)
    return () => canvas.remove()
  }, [canvas])

  useLayoutEffect(() => {
    if (cursor) pointer.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [cursor])

  useLayoutEffect(() => {
    selectedItem.current?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  function select(index: number) {
    setSelected(index)
    setCursor(undefined)
    const region = regions[index]
    if (!region) return
    const box = viewport.current!
    box.scrollLeft = (region.x + region.width / 2) * box.scrollWidth - box.clientWidth / 2
    box.scrollTop = (region.y + region.height / 2) * box.scrollHeight - box.clientHeight / 2
  }

  function cancel() {
    if (start) onDrawing?.(false)
    setStart(undefined)
    setCursor(undefined)
    setHover(undefined)
    setSelected(-1)
  }

  function change(next: Region[]) {
    setHistory((past) => [...past.slice(-19), [...regions]])
    cancel()
    onChange(next)
  }

  function choose(p: Point) {
    if (!start) {
      const hit = regions.findIndex(
        (r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height,
      )
      if (hit !== -1) {
        select(hit)
        return
      }
      setSelected(-1)
      setStart(p)
      onDrawing?.(true)
      return
    }
    const width = Math.abs(start.x - p.x)
    const height = Math.abs(start.y - p.y)
    if (width * canvas.width < 1 || height * canvas.height < 1) return
    change([
      ...regions,
      { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), width, height, kind: 'manual' },
    ])
  }

  function cancelOnEscape(e: React.KeyboardEvent) {
    if (e.key === 'Escape' && (start || active)) {
      // 선택 취소 버튼으로 이동한 뒤에도 시트를 닫기 전에 선택만 해제한다.
      e.stopPropagation()
      cancel()
      page.current?.focus({ preventScroll: true })
    }
  }

  return (
    <div
      className="photo-mask"
      role="group"
      aria-label="개인정보 편집"
      onKeyDownCapture={cancelOnEscape}
    >
      <div className="photo-mask__tools">
        <DocumentZoom viewport={viewport} zoom={zoom} onZoom={setZoom} disabled={disabled} />
        <select
          aria-label="가린 곳 선택"
          className="t-label-s"
          value={active ? selected : -1}
          disabled={disabled || !!start || !regions.length}
          onChange={(e) => select(Number(e.target.value))}
        >
          <option value={-1}>가린 곳 {regions.length}개</option>
          {regions.map((region, i) => (
            <option key={i} value={i}>
              {i + 1}. {labels[region.kind]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="photo-mask__undo t-label-s"
          aria-label="한 단계 되돌리기"
          disabled={disabled || !!start || !history.length}
          onClick={() => {
            cancel()
            setHistory(history.slice(0, -1))
            onChange(history[history.length - 1]!)
          }}
        >
          <Icon name="undo" size={17} strokeWidth={2} />
          <span>되돌리기</span>
        </button>
      </div>

      <div
        ref={viewport}
        className="photo-mask__viewport review__viewport"
        role="region"
        aria-label="계약서 편집"
      >
        <button
          ref={page}
          type="button"
          className="photo-mask__page"
          style={{ width: percent(zoom) }}
          disabled={disabled}
          aria-describedby={helpId}
          aria-label={start ? '반대쪽 모서리 선택' : '가릴 영역 시작점 선택'}
          onPointerDown={(e) => {
            pan.current = null
            if (disabled || e.pointerType !== 'mouse' || e.button !== 0) return
            const box = viewport.current!
            if (box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight) return
            e.currentTarget.setPointerCapture?.(e.pointerId)
            pan.current = {
              x: e.clientX,
              y: e.clientY,
              left: box.scrollLeft,
              top: box.scrollTop,
              moved: false,
            }
          }}
          onPointerMove={(e) => {
            if (start && e.pointerType === 'mouse' && !e.buttons) {
              const rect = e.currentTarget.getBoundingClientRect()
              setCursor(undefined)
              setHover({
                x: clip((e.clientX - rect.left) / rect.width),
                y: clip((e.clientY - rect.top) / rect.height),
              })
            }
            const from = pan.current
            if (!from || !(e.buttons & 1)) return
            const dx = e.clientX - from.x
            const dy = e.clientY - from.y
            if (!from.moved && Math.hypot(dx, dy) < 4) return
            from.moved = true
            viewport.current!.scrollLeft = from.left - dx
            viewport.current!.scrollTop = from.top - dy
          }}
          onPointerLeave={() => setHover(undefined)}
          onKeyDown={(e) => {
            if (!e.key.startsWith('Arrow')) return
            e.preventDefault()
            const { x, y } = cursor ?? start ?? { x: 0.5, y: 0.5 }
            const step = (e.shiftKey ? 0.05 : 0.01) / zoom
            setCursor({
              x: clip(x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0)),
              y: clip(y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0)),
            })
          }}
          onClick={(e) => {
            if (!e.detail) {
              choose(cursor ?? start ?? { x: 0.5, y: 0.5 })
              return
            }
            if (pan.current?.moved) return
            const r = e.currentTarget.getBoundingClientRect()
            if (!r.width || !r.height) return
            setCursor(undefined)
            choose({
              x: clip((e.clientX - r.left) / r.width),
              y: clip((e.clientY - r.top) / r.height),
            })
          }}
        >
          <span ref={source} />
          {regions.map((r, i) => (
            <span
              key={i}
              className={
                'photo-mask__cover' + (selected === i ? ' photo-mask__cover--selected' : '')
              }
              style={bounds(r, canvas)}
            />
          ))}
          {start && end && (
            <span
              className="photo-mask__outline"
              style={{
                left: percent(Math.min(start.x, end.x)),
                top: percent(Math.min(start.y, end.y)),
                width: percent(Math.abs(start.x - end.x)),
                height: percent(Math.abs(start.y - end.y)),
              }}
            />
          )}
          {start && (
            <span
              className="photo-mask__point"
              style={{ left: percent(start.x), top: percent(start.y) }}
            />
          )}
          {cursor && (
            <span
              ref={pointer}
              className="photo-mask__point photo-mask__cursor"
              style={{ left: percent(cursor.x), top: percent(cursor.y) }}
            />
          )}
        </button>
      </div>

      <div className="photo-mask__help t-body-3">
        <Icon name={active ? 'eyeOff' : 'selectArea'} size={18} strokeWidth={2} />
        <span id={helpId} role="status">
          {start
            ? '반대쪽 모서리를 눌러 주세요.'
            : active
              ? labels[active.kind] + ' 선택 중'
              : '가릴 곳의 대각선 양 끝을 차례로 눌러 주세요.'}
          <span className="sr-only">키보드는 방향키로 움직이고 Enter로 선택해요.</span>
        </span>
        {(start || active) && (
          <button type="button" disabled={disabled} onClick={cancel}>
            선택 취소
          </button>
        )}
        {active && (
          <button
            type="button"
            className="photo-mask__remove t-label-s"
            disabled={disabled}
            onClick={() => change(regions.filter((_, i) => i !== selected))}
          >
            가리기 해제
          </button>
        )}
      </div>

      <aside className="photo-mask__side" aria-label="가린 영역 확인">
        <h3 className="t-title-2">
          가린 곳 <span className="tabular">{regions.length}</span>
        </h3>
        <p role="status" className="photo-mask__notice t-body-3">
          {warning ??
            (regions.length
              ? '이름·연락처·서명·도장 등 빠진 곳을 직접 가려 주세요.'
              : '자동으로 가린 곳이 없어요. 이름·번호·서명·도장을 직접 확인해 주세요.')}
        </p>
        {!!regions.length && (
          <div className="photo-mask__list">
            {regions.map((region, i) => (
              <button
                type="button"
                key={i}
                ref={selected === i ? selectedItem : undefined}
                aria-label={`${i + 1}번 ${labels[region.kind]} 위치 보기`}
                aria-pressed={selected === i}
                disabled={disabled || !!start}
                onClick={() => select(i)}
              >
                <span className="tabular t-label-s">{i + 1}</span>
                <span className="t-label-m">{labels[region.kind]}</span>
                <Icon name="chevronRight" size={16} strokeWidth={2} />
              </button>
            ))}
          </div>
        )}
        <p className="photo-mask__tip t-body-3">
          <Icon name="info" size={16} strokeWidth={2} />
          가린 곳을 선택하면 그 위치로 이동해요. 잘못 가린 곳은 해제할 수 있어요.
        </p>
      </aside>
    </div>
  )
}
