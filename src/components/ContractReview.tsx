import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  buildDocument,
  encodePage,
  openPages,
  renderPreview,
  textTokens,
  type PageSource,
} from '../masking/pages'
import type { createScanner, Detection } from '../masking/ocr'
import { BottomSheet } from './BottomSheet'
import { Button } from './Button'
import { Checkbox } from './Checkbox'
import { DocumentZoom, PhotoMask } from './PhotoMask'
import type { MaskRequest } from './MaskingSheet'
import './ContractReview.css'

type Session = { source: PageSource; scanner: ReturnType<typeof createScanner> }
type Draft = Detection & { image?: Blob }
type Step = { index: number; preview?: File }

export function ContractReview({ files, finish }: MaskRequest) {
  const [session, setSession] = useState<Session>()
  const [failed, setFailed] = useState(false)
  const [pages, setPages] = useState<Draft[]>([])
  const [step, setStep] = useState<Step>({ index: 0 })
  const close = useCallback(() => finish(null), [finish])
  const fail = useCallback(() => setFailed(true), [])
  const asPdf = files.length > 1 || files[0]?.type === 'application/pdf'
  useEffect(() => {
    let cancelled = false
    let source: PageSource | undefined
    let scanner: Session['scanner'] | undefined
    async function open() {
      source = await openPages(files)
      if (cancelled) {
        source.close()
        return
      }
      const { createScanner } = await import('../masking/ocr')
      if (cancelled) return
      scanner = createScanner()
      setSession({ source, scanner })
    }
    open().catch(() => {
      if (!cancelled) fail()
    })
    return () => {
      cancelled = true
      scanner?.close()
      source?.close()
    }
  }, [files, fail])

  if (failed || !session)
    return (
      <BottomSheet
        open
        title="개인정보 가리기"
        onClose={close}
        footer={
          failed && (
            <Button block size="xl" onClick={() => finish('reset')}>
              파일 다시 선택하기
            </Button>
          )
        }
      >
        {failed ? (
          <p className="t-body-2" role="alert">
            사본을 만들지 못해 전송하지 않았어요. 잠기지 않은 PDF나 사진을 사용해 주세요. 최대 20쪽,
            전송 파일은 20MB까지예요.
          </p>
        ) : (
          <p className="t-body-2" role="status">
            이 기기에서 문서를 열고 있어요.
          </p>
        )}
      </BottomSheet>
    )
  const { index, preview } = step
  const count = session.source.count
  if (preview)
    return (
      <Preview
        key={'preview' + index}
        file={preview}
        index={index}
        count={count}
        close={close}
        fail={fail}
        edit={() => setStep({ index })}
        next={() =>
          index + 1 === count ? finish([preview]) : setStep({ index: index + 1, preview })
        }
        previous={() => setStep({ index: index - 1, preview })}
      />
    )
  return (
    <Editor
      key={index}
      session={session}
      index={index}
      initial={pages[index]}
      asPdf={asPdf}
      close={close}
      fail={fail}
      move={async (draft, forward) => {
        const updated = pages.slice()
        updated[index] = draft
        if (forward && index + 1 === count) {
          const images = Array.from({ length: count }, (_, i) => {
            const image = updated[i]?.image
            if (!image) throw new Error()
            return image
          })
          const result = await buildDocument(images, asPdf)
          setPages(updated)
          setStep({ index: 0, preview: result })
        } else {
          setPages(updated)
          setStep({ index: index + (forward ? 1 : -1) })
        }
      }}
    />
  )
}

type Navigation = { index: number; close: () => void; fail: () => void }
type EditProps = Navigation & {
  session: Session
  asPdf: boolean
  initial?: Draft
  move: (draft: Draft, forward: boolean) => Promise<void>
}

function Editor({ session, index, initial, asPdf, move, close, fail }: EditProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement>()
  const [detection, setDetection] = useState<Detection>()
  const [percent, setPercent] = useState(0)
  const [drawing, setDrawing] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const { source, scanner } = session
  useEffect(() => {
    let cancelled = false
    let image: HTMLCanvasElement | undefined
    async function load() {
      // StrictMode의 첫 효과가 정리된 다음 렌더링을 시작한다.
      await Promise.resolve()
      if (cancelled) return
      image = await source.render(index)
      if (cancelled) {
        image.width = image.height = 0
        return
      }
      const detected = initial ?? (await scanner.scan(image, textTokens(image), setPercent))
      if (!cancelled) {
        setCanvas(image)
        setDetection(detected)
      }
    }
    load().catch(() => {
      if (!cancelled) fail()
    })
    return () => {
      cancelled = true
      if (image) image.width = image.height = 0
    }
  }, [index, initial, scanner, source, fail])

  async function save(forward: boolean) {
    if (!detection || !canvas || drawing || busy || (forward && !confirmed)) return
    setBusy(true)
    try {
      const image = forward ? await encodePage(canvas, detection.regions, asPdf) : undefined
      await move({ ...detection, image }, forward)
    } catch {
      fail()
    }
  }
  const count = source.count
  const ready = detection && canvas
  return (
    <BottomSheet
      open
      layout="document"
      titleDetail={<PageNumber index={index} count={count} />}
      title="개인정보 가리기"
      onClose={close}
      footer={
        ready && (
          <>
            <label className="masking__confirm t-label-m">
              <Checkbox
                checked={confirmed}
                disabled={busy || drawing}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {detection.regions.length
                ? '이 쪽의 개인정보를 모두 가렸어요'
                : '이 쪽에 가릴 개인정보가 없어요'}
            </label>
            <div className="review__actions">
              {index > 0 && (
                <Button
                  variant="secondary"
                  size="xl"
                  disabled={busy || drawing}
                  onClick={() => save(false)}
                >
                  이전 쪽
                </Button>
              )}
              <Button size="xl" disabled={!confirmed || busy || drawing} onClick={() => save(true)}>
                {busy
                  ? '사본 만드는 중…'
                  : index + 1 === count
                    ? '전송 전 미리보기'
                    : '다음 쪽 확인하기'}
              </Button>
            </div>
          </>
        )
      }
    >
      {!ready ? (
        <div role="status" className="review__loading">
          <p className="t-label-l">
            {percent ? '개인정보를 찾고 있어요' : '글자를 읽을 준비를 하고 있어요'}
          </p>
          <progress aria-label="글자 인식" max={100} value={percent || undefined} />
          <p className="masking__hint t-body-3">
            이 기기에서 처리해요. 처음에는 조금 더 걸릴 수 있어요.
          </p>
        </div>
      ) : (
        <PhotoMask
          canvas={canvas}
          regions={detection.regions}
          warning={detection.warning}
          disabled={busy}
          onDrawing={(active) => {
            setDrawing(active)
            if (active) setConfirmed(false)
          }}
          onChange={(regions) => {
            setDetection({ regions, warning: detection.warning })
            setConfirmed(false)
          }}
        />
      )}
    </BottomSheet>
  )
}

function PageNumber({ index, count }: { index: number; count: number }) {
  return (
    <div className="review__counter t-label-m tabular">
      {index + 1} / {count}쪽
    </div>
  )
}

function Preview({
  file,
  index,
  count,
  close,
  fail,
  edit,
  next,
  previous,
}: Navigation & {
  file: File
  count: number
  edit: () => void
  next: () => void
  previous: () => void
}) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement>()
  const noticeId = useId()
  const [zoom, setZoom] = useState(1)
  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let image: HTMLCanvasElement | undefined
    renderPreview(file, index)
      .then((c) => {
        if (cancelled) {
          c.width = c.height = 0
          return
        }
        image = c
        setCanvas(c)
      })
      .catch(() => {
        if (!cancelled) fail()
      })
    return () => {
      cancelled = true
      if (image) image.width = image.height = 0
    }
  }, [file, index, fail])
  return (
    <BottomSheet
      open
      layout="document"
      titleDetail={<PageNumber index={index} count={count} />}
      title="전송할 사본 확인"
      onClose={close}
      footer={
        <div className="review__actions">
          {index > 0 && (
            <Button variant="secondary" size="xl" onClick={previous}>
              이전 쪽
            </Button>
          )}
          <Button
            size="xl"
            aria-describedby={canvas ? noticeId : undefined}
            disabled={!canvas}
            onClick={next}
          >
            {index + 1 === count ? '가린 파일 올리기' : '다음 쪽 보기'}
          </Button>
        </div>
      }
    >
      {canvas ? (
        <div className="review__preview">
          <div className="review__toolbar">
            <DocumentZoom viewport={viewport} zoom={zoom} onZoom={setZoom} />
            <Button variant="secondary" size="m" onClick={edit}>
              가린 곳 수정
            </Button>
          </div>
          <div
            className="review__copy review__viewport"
            role="region"
            aria-label="전송할 사본"
            aria-describedby={noticeId}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 포커스를 받아야 키보드로 긴 사본을 스크롤할 수 있다.
            tabIndex={0}
            ref={viewport}
          >
            <div
              style={{ width: zoom * 100 + '%' }}
              ref={(node) => {
                if (node && canvas.parentNode !== node) node.replaceChildren(canvas)
              }}
            />
          </div>
          <p id={noticeId} className="review__notice t-body-2">
            <strong className="t-title-2">서명과 도장은 꼭 직접 확인해 주세요</strong>
            <span>이 사본만 전송해요. 개인정보가 보이면 ‘가린 곳 수정’에서 가려 주세요.</span>
          </p>
        </div>
      ) : (
        <p className="review__loading" role="status">
          사본을 확인하고 있어요.
        </p>
      )}
    </BottomSheet>
  )
}
