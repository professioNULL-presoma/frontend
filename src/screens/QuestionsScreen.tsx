import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { getAnalysis, type Finding } from '../api/analysis'
import { ContractError } from '../api/contracts'
import {
  QUESTION_MAX_LENGTH,
  addQuestion,
  deleteQuestion,
  listQuestions,
  type Question,
} from '../api/questions'
import { Badge } from '../components/Badge'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { RISK_BADGE } from '../components/IssueCard'
import { TopBar } from '../components/TopBar'
import './QuestionsScreen.css'

type Props = {
  contractId: string
  accessToken: string
  /** 결과 화면과 같이 쓰는 "고른 AI 질문" (findingId). 서버에 저장하지 않는다 */
  picked: string[]
  onPicksChange: (findingIds: string[]) => void
  onBack: () => void
  onUnauthorized: () => void
}

type Loaded = { questions: Question[]; findings: Map<string, Finding> }
type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: Loaded }
  | { kind: 'error'; message: string; retryable: boolean }

/** 고른 질문을 구분하는 값: 결과 카드 id. 백엔드가 findingId 를 안 주면 질문 id */
const pickKey = (q: Question) => q.findingId ?? q.id
const codeOf = (e: unknown) => (e instanceof ContractError ? e.code : undefined)

/** 복사할 글: 번호를 붙인 질문 목록 */
export const formatForCopy = (texts: string[]) => texts.map((t, i) => `${i + 1}. ${t}`).join('\n')

/** 07 집주인에게 물어볼 질문 (docs/design-harness.md 5-1절) */
export function QuestionsScreen({
  contractId,
  accessToken,
  picked,
  onPicksChange,
  onBack,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [copied, setCopied] = useState<string>()
  const handlers = useRef({ onUnauthorized })
  useEffect(() => {
    handlers.current = { onUnauthorized }
  })

  useEffect(() => {
    let cancelled = false
    // 질문은 꼭 있어야 하고, 결과 카드(위험도·제목)는 없으면 질문만 보여 준다
    Promise.all([
      listQuestions(contractId, accessToken),
      getAnalysis(contractId, accessToken).catch((e: unknown) => {
        if (codeOf(e) === 'UNAUTHORIZED') throw e
        return null
      }),
    ]).then(
      ([questions, analysis]) => {
        if (cancelled) return
        const findings = new Map((analysis?.findings ?? []).map((f) => [f.id, f]))
        setState({ kind: 'ready', data: { questions, findings } })
      },
      (e: unknown) => {
        if (cancelled) return
        const code = codeOf(e)
        if (code === 'UNAUTHORIZED') return handlers.current.onUnauthorized()
        setState(
          code === 'CONTRACT_NOT_FOUND'
            ? { kind: 'error', message: '계약서를 찾을 수 없어요.', retryable: false }
            : { kind: 'error', message: '질문을 불러오지 못했어요.', retryable: true },
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [contractId, accessToken, attempt])

  const retry = useCallback(() => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const setQuestions = (update: (qs: Question[]) => Question[]) =>
    setState((s) =>
      s.kind === 'ready'
        ? { kind: 'ready', data: { ...s.data, questions: update(s.data.questions) } }
        : s,
    )

  const fail = (e: unknown, fallback: string) => {
    if (codeOf(e) === 'UNAUTHORIZED') return onUnauthorized()
    setNotice(e instanceof ContractError ? e.message : fallback)
  }

  const onAdd = async (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setBusy(true)
    setNotice(undefined)
    try {
      const added = await addQuestion(contractId, text, accessToken)
      setQuestions((qs) => (qs.some((q) => q.id === added.id) ? qs : [...qs, added]))
      setDraft('')
      setCopied(undefined)
    } catch (err) {
      fail(err, '질문을 추가하지 못했어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async (q: Question) => {
    setNotice(undefined)
    try {
      await deleteQuestion(contractId, q.id, accessToken)
      setQuestions((qs) => qs.filter((x) => x.id !== q.id))
      setCopied(undefined)
    } catch (err) {
      // 이미 지워진 질문이면 화면에서도 뺀다
      if (codeOf(err) === 'QUESTION_NOT_FOUND') {
        setQuestions((qs) => qs.filter((x) => x.id !== q.id))
        return
      }
      fail(err, '질문을 지우지 못했어요. 잠시 후 다시 시도해 주세요.')
    }
  }

  const togglePick = (findingId: string) => {
    setCopied(undefined)
    onPicksChange(
      picked.includes(findingId) ? picked.filter((x) => x !== findingId) : [...picked, findingId],
    )
  }

  if (state.kind !== 'ready') {
    return (
      <div className="questions">
        <TopBar title="집주인에게 물어볼 질문" onBack={onBack} />
        {state.kind === 'loading' ? (
          <p className="t-body-2 questions__muted questions__status" aria-busy="true">
            질문을 불러오고 있어요
          </p>
        ) : (
          <div className="questions__status" role="alert">
            <p className="t-title-2">{state.message}</p>
            <Button variant="secondary" size="m" onClick={state.retryable ? retry : onBack}>
              {state.retryable ? '다시 시도' : '결과로 돌아가기'}
            </Button>
          </div>
        )}
      </div>
    )
  }

  const { questions, findings } = state.data
  const ai = questions.filter((q) => q.source === 'AI')
  const mine = questions.filter((q) => q.source === 'USER')
  const isPicked = (q: Question) => picked.includes(pickKey(q))
  const pickedAi = ai.filter(isPicked)
  const suggested = ai.filter((q) => !isPicked(q))
  const toAsk = [...pickedAi, ...mine]

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatForCopy(toAsk.map((q) => q.questionText)))
      setCopied('복사했어요. 문자나 메신저에 붙여 넣으세요.')
    } catch {
      setCopied('복사하지 못했어요. 질문을 길게 눌러 직접 복사해 주세요.')
    }
  }

  const meta = (q: Question) => {
    const f = q.findingId ? findings.get(q.findingId) : undefined
    if (q.source === 'USER') return <span className="t-body-3 questions__muted">내가 쓴 질문</span>
    if (!f) return <span className="t-body-3 questions__muted">추천 질문</span>
    const badge = RISK_BADGE[f.riskLevel]
    return (
      <>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <span className="t-body-3 questions__muted questions__finding">{f.title}</span>
      </>
    )
  }

  const card = (
    q: Question,
    action: { label: string; name: string; on: () => void; add?: boolean },
  ) => (
    <li key={q.id} className="questions__card">
      <p className="t-body-2">{q.questionText}</p>
      <div className="questions__meta">
        {meta(q)}
        <button
          type="button"
          className={`questions__action t-label-m${action.add ? ' questions__action--add' : ''}`}
          aria-label={action.name}
          onClick={action.on}
        >
          {action.label}
        </button>
      </div>
    </li>
  )

  return (
    <div className="questions">
      <TopBar title="집주인에게 물어볼 질문" onBack={onBack} />

      <div className="questions__body">
        <div className="questions__headline">
          <h2 className="t-h3">
            계약 전에
            <br />
            이렇게 물어보세요
          </h2>
          <p className="t-body-2 questions__sub">
            답을 문자로 받아 두면 나중에 다툼이 생겨도 도움이 돼요.
          </p>
        </div>

        <section aria-labelledby="q-ask">
          <div className="questions__head">
            <h3 id="q-ask" className="t-title-1">
              물어볼 질문 <span className="questions__count tabular">{toAsk.length}</span>
            </h3>
            <p className="t-body-3 questions__muted">
              결과 화면에서 고른 질문과 직접 쓴 질문이에요.
            </p>
          </div>
          {toAsk.length === 0 ? (
            <p className="t-body-2 questions__empty">아래 추천 질문에서 고르거나 직접 써 보세요.</p>
          ) : (
            <ul className="questions__list" aria-labelledby="q-ask">
              {pickedAi.map((q) =>
                card(q, {
                  label: '빼기',
                  name: `물어볼 질문에서 빼기: ${q.questionText}`,
                  on: () => togglePick(pickKey(q)),
                }),
              )}
              {mine.map((q) =>
                card(q, {
                  label: '삭제',
                  name: `내가 쓴 질문 삭제: ${q.questionText}`,
                  on: () => void onDelete(q),
                }),
              )}
            </ul>
          )}
        </section>

        <section aria-labelledby="q-write">
          <h3 id="q-write" className="t-title-1 questions__head">
            직접 질문 쓰기
          </h3>
          <form className="questions__form" onSubmit={(e) => void onAdd(e)}>
            <label htmlFor="q-draft" className="sr-only">
              직접 쓸 질문
            </label>
            <input
              id="q-draft"
              className="questions__input t-body-2"
              placeholder="궁금한 점을 직접 적어 보세요"
              value={draft}
              maxLength={QUESTION_MAX_LENGTH}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              size="m"
              disabled={!draft.trim() || busy}
              aria-busy={busy}
            >
              추가
            </Button>
          </form>
          {notice && (
            <p className="t-body-3 questions__notice" role="alert">
              {notice}
            </p>
          )}
        </section>

        <section aria-labelledby="q-suggest">
          <div className="questions__head">
            <h3 id="q-suggest" className="t-title-1">
              추천 질문 <span className="questions__count tabular">{suggested.length}</span>
            </h3>
            <p className="t-body-3 questions__muted">분석 결과를 보고 집사가 골랐어요.</p>
          </div>
          {suggested.length === 0 ? (
            <p className="t-body-2 questions__empty">
              {ai.length === 0 ? '추천 질문이 없어요.' : '추천 질문을 모두 골랐어요.'}
            </p>
          ) : (
            <ul className="questions__list" aria-labelledby="q-suggest">
              {suggested.map((q) =>
                card(q, {
                  label: '+ 추가',
                  name: `물어볼 질문에 추가: ${q.questionText}`,
                  on: () => togglePick(pickKey(q)),
                  add: true,
                }),
              )}
            </ul>
          )}
        </section>
      </div>

      <BottomCTA onClick={() => void copy()} disabled={toAsk.length === 0} info={copied}>
        {toAsk.length > 0 ? `질문 ${toAsk.length}개 복사하기` : '질문 복사하기'}
      </BottomCTA>
    </div>
  )
}
