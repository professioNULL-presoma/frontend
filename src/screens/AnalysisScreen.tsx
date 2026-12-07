import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ContractError,
  getContractStatus,
  isSettled,
  type ProcessingStatus,
} from '../api/contracts'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { TopBar } from '../components/TopBar'
import './AnalysisScreen.css'

type Props = {
  contractId: string
  accessToken: string
  /** 분석이 끝나면 결과 화면으로 */
  onCompleted: (contractId: string) => void
  /** 다시 찍기·다시 올리기 → 업로드 화면 */
  onRetake: () => void
  /** 내역으로 */
  onHome: () => void
  onUnauthorized: () => void
}

/** 상태를 다시 물어보는 간격 */
export const POLL_MS = 3000
/** 분석은 끝났는데 결과가 아직 공개되지 않았을 때 기다리는 횟수 (3초 × 10 = 30초) */
export const PUBLISH_WAIT_TRIES = 10

type State =
  | { kind: 'loading' }
  | { kind: 'progress'; status: ProcessingStatus }
  /** 분석은 끝났지만 결과가 아직 공개되지 않음 (COMPLETED + hasResult false) */
  | { kind: 'publishing' }
  | { kind: 'unpublished' }
  | { kind: 'retake'; pages: number[] }
  | { kind: 'failed'; reason: string | null }
  | { kind: 'error'; message: string }

/** 05 진행 단계. 서버 상태(processing_status)와 1:1로 맞춘다. */
const STEPS: { status: ProcessingStatus; label: string; doing: string }[] = [
  { status: 'OCR_PROCESSING', label: '글자 읽기', doing: '사진에서 글자를 읽고 있어요' },
  { status: 'EXTRACTING', label: '항목 정리', doing: '보증금·월세 같은 항목을 찾고 있어요' },
  { status: 'REVIEWING', label: '조건 검토', doing: '불리한 조건이 없는지 살펴보고 있어요' },
]

/** 지금 몇 번째 단계인지. 대기 중(UPLOADED)은 -1, 모르는 상태 값은 첫 단계로 본다. */
const stepIndex = (s: ProcessingStatus) =>
  s === 'UPLOADED'
    ? -1
    : Math.max(
        0,
        STEPS.findIndex((x) => x.status === s),
      )

/** [2] → "2쪽", [1, 3] → "1쪽, 3쪽" */
export const formatPages = (pages: number[]) =>
  [...new Set(pages)]
    .sort((a, b) => a - b)
    .map((n) => `${n}쪽`)
    .join(', ')

const RETAKE_TIPS = [
  '밝은 곳에서 그림자 없이 찍어요',
  '종이를 평평하게 펴고 네 모서리가 다 보이게 찍어요',
  '흔들리지 않게 가까이에서 찍어요',
  '모든 페이지를 순서대로 다시 올려요',
]

/** 05 분석 진행 중 · 05-1 다시 찍기 안내 · 분석 실패 */
export function AnalysisScreen({
  contractId,
  accessToken,
  onCompleted,
  onRetake,
  onHome,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // 콜백이 바뀌어도 폴링을 다시 시작하지 않게 최신 값만 들고 있는다
  const handlers = useRef({ onCompleted, onUnauthorized })
  useEffect(() => {
    handlers.current = { onCompleted, onUnauthorized }
  })

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let publishTries = 0

    const poll = async () => {
      try {
        const contract = await getContractStatus(contractId, accessToken)
        const status = contract.processingStatus
        if (cancelled) return
        // 목록에서 찾은 경우(hasResult 없음)는 결과가 있다고 본다
        if (status === 'COMPLETED' && contract.hasResult !== false)
          return handlers.current.onCompleted(contractId)
        if (status === 'COMPLETED') {
          // 결과 화면으로 보내면 409로 다시 여기로 와서 화면이 반복된다 → 여기서 기다린다
          publishTries += 1
          if (publishTries > PUBLISH_WAIT_TRIES) return setState({ kind: 'unpublished' })
          setState({ kind: 'publishing' })
          timer = setTimeout(() => void poll(), POLL_MS)
          return
        }
        if (status === 'RETAKE_REQUIRED')
          return setState({ kind: 'retake', pages: contract.retakePages ?? [] })
        if (status === 'FAILED')
          return setState({ kind: 'failed', reason: contract.failure?.message ?? null })
        setState({ kind: 'progress', status })
        if (!isSettled(status)) timer = setTimeout(() => void poll(), POLL_MS)
      } catch (e) {
        if (cancelled) return
        if (e instanceof ContractError && e.code === 'UNAUTHORIZED')
          return handlers.current.onUnauthorized()
        setState({
          kind: 'error',
          message:
            e instanceof ContractError && e.code === 'CONTRACT_NOT_FOUND'
              ? '계약서를 찾을 수 없어요.'
              : '분석 상태를 불러오지 못했어요.',
        })
      }
    }

    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [contractId, accessToken, attempt])

  const retry = useCallback(() => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  if (state.kind === 'retake') {
    return (
      <div className="analysis">
        <TopBar title="다시 찍기" onBack={onHome} />
        <div className="analysis__body">
          <span className="analysis__hero analysis__hero--caution" aria-hidden="true">
            <Icon name="camera" size={32} />
          </span>
          <div className="analysis__headline">
            <h2 className="t-h3">
              글자가 잘 안 보여서
              <br />
              다시 찍어 주세요
            </h2>
            <p className="t-body-2 analysis__secondary">
              {state.pages.length > 0
                ? `${formatPages(state.pages)}의 글자를 읽기 어려워요. 모든 페이지를 순서대로 다시 올려 주세요.`
                : '흐리거나 가려진 부분이 있으면 조건을 정확히 읽을 수 없어요.'}
            </p>
          </div>
          <section className="analysis__tips" aria-labelledby="retake-tips-title">
            <h3 id="retake-tips-title" className="t-label-m">
              이렇게 찍어 주세요
            </h3>
            <ul>
              {RETAKE_TIPS.map((t) => (
                <li key={t} className="t-body-2">
                  <Icon name="check" size={20} strokeWidth={2} />
                  {t}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <BottomCTA onClick={onRetake}>다시 찍어서 올리기</BottomCTA>
      </div>
    )
  }

  if (state.kind === 'failed') {
    return (
      <div className="analysis">
        <TopBar title="분석 결과" onBack={onHome} />
        <div className="analysis__body" role="alert">
          <span className="analysis__hero analysis__hero--warning" aria-hidden="true">
            <Icon name="warn" size={32} />
          </span>
          <div className="analysis__headline">
            <h2 className="t-h3">분석하지 못했어요</h2>
            {state.reason && <p className="t-title-2">{state.reason}</p>}
            <p className="t-body-2 analysis__secondary">
              잠시 후 계약서를 다시 올려 주세요.
              <br />
              계속 안 되면 다른 사진으로 시도해 보세요.
            </p>
          </div>
        </div>
        <BottomCTA onClick={onRetake}>다시 올리기</BottomCTA>
      </div>
    )
  }

  const current =
    state.kind === 'progress'
      ? stepIndex(state.status)
      : state.kind === 'publishing' || state.kind === 'unpublished'
        ? STEPS.length
        : -1
  const doing =
    state.kind === 'publishing'
      ? '분석을 마치고 결과를 정리하고 있어요'
      : (STEPS[current]?.doing ?? '곧 분석을 시작해요')

  return (
    <div className="analysis">
      <TopBar title="분석 중" onBack={onHome} />
      <div className="analysis__body">
        <div className="analysis__headline">
          <h2 className="t-h3">
            계약서를 꼼꼼히
            <br />
            읽고 있어요
          </h2>
          <p className="t-body-2 analysis__secondary">
            보통 1~2분 걸려요. 화면을 나가도 분석은 계속돼요.
          </p>
        </div>

        {state.kind === 'error' || state.kind === 'unpublished' ? (
          <div className="analysis__error" role="alert">
            <p className="t-title-2">
              {state.kind === 'error'
                ? state.message
                : '분석은 끝났는데 결과를 아직 불러올 수 없어요.'}
            </p>
            <Button variant="secondary" size="m" onClick={retry}>
              다시 시도
            </Button>
          </div>
        ) : (
          <ol className="analysis__steps" aria-busy={state.kind === 'loading'}>
            {STEPS.map((step, i) => {
              const status = i < current ? 'done' : i === current ? 'current' : 'todo'
              return (
                <li
                  key={step.status}
                  className={`analysis__step analysis__step--${status}`}
                  aria-current={status === 'current' ? 'step' : undefined}
                >
                  <span className="analysis__step-mark" aria-hidden="true">
                    {status === 'done' ? (
                      <Icon name="check" size={16} strokeWidth={2.5} />
                    ) : status === 'current' ? (
                      <Icon name="loader" size={16} strokeWidth={2.5} />
                    ) : (
                      <span className="tabular">{i + 1}</span>
                    )}
                  </span>
                  <span className="t-title-2">{step.label}</span>
                  <span className="sr-only">
                    {status === 'done' ? '완료' : status === 'current' ? '진행 중' : '대기'}
                  </span>
                </li>
              )
            })}
          </ol>
        )}

        {state.kind !== 'error' && state.kind !== 'unpublished' && (
          <p className="t-body-3 analysis__muted" aria-live="polite">
            {doing}
          </p>
        )}
      </div>
      <BottomCTA onClick={onHome}>내역에서 기다리기</BottomCTA>
    </div>
  )
}
