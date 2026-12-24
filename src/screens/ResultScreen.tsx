import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getAnalysis,
  type Analysis,
  type Finding,
  type FindingCategory,
  type RiskLevel,
} from '../api/analysis'
import { ContractError } from '../api/contracts'
import { Badge } from '../components/Badge'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { IssueCard } from '../components/IssueCard'
import { TopBar } from '../components/TopBar'
import { AllFindingsView } from './AllFindingsView'
import { formatWon, propertyTypeLabel } from '../data/analysisResult'
import { formatDate } from './HistoryScreen'
import './ResultScreen.css'

/** findings.md category 코드표의 화면 구역 */
const SECTIONS: { category: FindingCategory; title: string; sub: string }[] = [
  { category: 'MUST_KNOW', title: '꼭 알아야 할 점', sub: '계약 전에 내 부담이 되는 조건이에요.' },
  {
    category: 'DISCUSS',
    title: '집주인과 상의할 점',
    sub: '바로 거절할 조건은 아니지만, 미리 확인하면 좋아요.',
  },
  {
    category: 'MISSING',
    title: '계약서에 빠진 내용',
    sub: '계약서에 없어서 집주인과 미리 정해 두면 좋아요.',
  },
]

const RISK_ORDER: Record<RiskLevel, number> = { CAUTION: 0, CHECK: 1, GOOD: 2 }
const count = (findings: Finding[], risk: RiskLevel) =>
  findings.filter((f) => f.riskLevel === risk).length

type ViewProps = {
  analysis: Analysis
  onBack?: () => void
  onShowQuestions?: (findingIds: string[]) => void
  /** 고른 질문(findingId)을 밖에서 들고 있을 때. 07 질문 화면과 같이 쓴다 */
  picked?: string[]
  onPicksChange?: (findingIds: string[]) => void
  /** 06-1 전체 항목 보기 (아직 없음) */
  onShowAll?: () => void
}

/** 06 분석 결과 */
export function ResultView({
  analysis,
  onBack,
  onShowQuestions,
  onShowAll,
  picked,
  onPicksChange,
}: ViewProps) {
  const [ownPicks, setOwnPicks] = useState<string[]>([])
  const questions = picked ?? ownPicks
  const toggleQuestion = (id: string) => {
    const next = questions.includes(id) ? questions.filter((x) => x !== id) : [...questions, id]
    if (onPicksChange) onPicksChange(next)
    else setOwnPicks(next)
  }

  const { findings, conditions } = analysis
  const cautionCount = count(findings, 'CAUTION')
  const checkCount = count(findings, 'CHECK')
  const goodCount = count(findings, 'GOOD')
  // 양호 항목은 아래 "문제없어요" 줄로 모으고, 주의·확인만 구역별 카드로 보여 준다
  const sections = SECTIONS.map((s) => ({
    ...s,
    items: findings
      .filter((f) => f.category === s.category && f.riskLevel !== 'GOOD')
      .sort((a, b) => RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel]),
  })).filter((s) => s.items.length > 0)
  const firstIssueId = sections[0]?.items[0]?.id

  const place =
    analysis.title ??
    propertyTypeLabel(conditions.propertyType) ??
    conditions.propertyAddressMasked ??
    '내 계약서'
  const money = [
    ['보증금', conditions.depositAmount],
    ['월세', conditions.monthlyRentAmount],
    ['관리비', conditions.maintenanceFeeAmount],
  ] as const

  return (
    <div className="result">
      <TopBar title="분석 결과" onBack={onBack} />

      <section className="result__hero" aria-label="요약">
        <div className="result__headline">
          <p className="t-body-3 result__muted tabular">
            {place}
            {analysis.completedAt && ` · ${formatDate(analysis.completedAt)} 분석`}
          </p>
          <p className="t-h3">
            {cautionCount + checkCount > 0 ? (
              <>
                계약 전에 확인할 조건이
                <br />
                {cautionCount + checkCount}개 있어요
              </>
            ) : (
              <>
                눈에 띄는 문제는
                <br />
                찾지 못했어요
              </>
            )}
          </p>
          {analysis.summary && <p className="t-body-2 result__summary">{analysis.summary}</p>}
        </div>
        <dl className="result__money">
          {money.map(([k, v]) => (
            <div key={k}>
              <dt className="t-caption result__muted">{k}</dt>
              <dd className="t-title-1 tabular">
                {v === null ? (
                  <span className="result__muted" title="계약서에서 찾지 못했어요">
                    -<span className="sr-only">계약서에서 찾지 못했어요</span>
                  </span>
                ) : (
                  formatWon(v)
                )}
              </dd>
            </div>
          ))}
        </dl>
        <div className="result__badges">
          <Badge tone="warning">주의 {cautionCount}</Badge>
          <Badge tone="caution">확인 {checkCount}</Badge>
          <Badge tone="safe">양호 {goodCount}</Badge>
        </div>
      </section>

      {sections.map((s) => (
        <section key={s.category} className="result__section" aria-labelledby={`sec-${s.category}`}>
          <div className="result__section-head">
            <h2 id={`sec-${s.category}`} className="t-title-1">
              {s.title} <span className="result__muted tabular">{s.items.length}</span>
            </h2>
            <p className="t-body-3 result__muted">{s.sub}</p>
          </div>
          {s.items.map((f) => (
            <IssueCard
              key={f.id}
              finding={f}
              defaultExpanded={f.id === firstIssueId}
              added={questions.includes(f.id)}
              onToggleQuestion={toggleQuestion}
            />
          ))}
        </section>
      ))}

      {goodCount > 0 && (
        <>
          <div className="result__divider" />
          {onShowAll ? (
            <button type="button" className="result__safe-row" onClick={onShowAll}>
              <SafeRowContent goodCount={goodCount} total={findings.length} />
              <Icon name="chevronRight" size={20} strokeWidth={2} className="result__chev" />
            </button>
          ) : (
            <div className="result__safe-row">
              <SafeRowContent goodCount={goodCount} />
            </div>
          )}
        </>
      )}

      <p className="t-body-3 result__muted result__disclaimer">
        집사의 분석은 법률 자문이 아니에요.
        <br />
        중요한 결정 전에는 전문가와 상의하세요.
      </p>

      <BottomCTA onClick={() => onShowQuestions?.(questions)}>
        {questions.length > 0
          ? `집주인에게 물어볼 질문 ${questions.length}개 보기`
          : '집주인에게 물어볼 질문 보기'}
      </BottomCTA>
    </div>
  )
}

function SafeRowContent({ goodCount, total }: { goodCount: number; total?: number }) {
  return (
    <>
      <span className="result__safe-icon">
        <Icon name="check" size={22} strokeWidth={2} />
      </span>
      <span className="result__safe-text">
        <span className="t-title-2">양호 {goodCount}개 항목은 문제없어요</span>
        {total !== undefined && (
          <span className="t-body-3 result__muted">전체 {total}개 항목 보기</span>
        )}
      </span>
    </>
  )
}

type Props = {
  contractId: string
  accessToken: string
  onBack: () => void
  picked: string[]
  onPicksChange: (findingIds: string[]) => void
  /** 07 집주인에게 물어볼 질문 */
  onShowQuestions: () => void
  /** 'all'이면 06-1 전체 항목. 같은 결과 데이터를 쓴다 */
  view?: 'summary' | 'all'
  /** 06-1 전체 항목으로 */
  onShowAll?: () => void
  /** 아직 결과가 없으면(409) 05 진행 화면으로 */
  onNotReady: (contractId: string) => void
  onUnauthorized: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; analysis: Analysis }
  | { kind: 'error'; message: string; retryable: boolean }

/** 06 결과 화면: GET /contracts/{id}/analysis 를 불러와서 그린다 */
export function ResultScreen({
  contractId,
  accessToken,
  onBack,
  picked,
  onPicksChange,
  onShowQuestions,
  view = 'summary',
  onShowAll,
  onNotReady,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const handlers = useRef({ onNotReady, onUnauthorized })
  useEffect(() => {
    handlers.current = { onNotReady, onUnauthorized }
  })

  useEffect(() => {
    let cancelled = false
    getAnalysis(contractId, accessToken).then(
      (analysis) => {
        if (!cancelled) setState({ kind: 'ready', analysis })
      },
      (e: unknown) => {
        if (cancelled) return
        const code = e instanceof ContractError ? e.code : undefined
        if (code === 'UNAUTHORIZED') return handlers.current.onUnauthorized()
        if (code === 'ANALYSIS_NOT_READY') return handlers.current.onNotReady(contractId)
        setState(
          code === 'CONTRACT_NOT_FOUND'
            ? { kind: 'error', message: '계약서를 찾을 수 없어요.', retryable: false }
            : { kind: 'error', message: '결과를 불러오지 못했어요.', retryable: true },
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

  if (state.kind === 'ready' && view === 'all')
    return (
      <AllFindingsView
        analysis={state.analysis}
        picked={picked}
        onPicksChange={onPicksChange}
        onBack={onBack}
        onShowQuestions={onShowQuestions}
      />
    )
  if (state.kind === 'ready')
    return (
      <ResultView
        analysis={state.analysis}
        onBack={onBack}
        picked={picked}
        onPicksChange={onPicksChange}
        onShowQuestions={onShowQuestions}
        onShowAll={onShowAll}
      />
    )

  return (
    <div className="result">
      <TopBar title={view === 'all' ? '전체 항목' : '분석 결과'} onBack={onBack} />
      {state.kind === 'loading' ? (
        <p className="t-body-2 result__muted result__status" aria-busy="true">
          결과를 불러오고 있어요
        </p>
      ) : (
        <div className="result__status" role="alert">
          <p className="t-title-2">{state.message}</p>
          {state.retryable ? (
            <Button variant="secondary" size="m" onClick={retry}>
              다시 시도
            </Button>
          ) : (
            <Button variant="secondary" size="m" onClick={onBack}>
              내역으로
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
