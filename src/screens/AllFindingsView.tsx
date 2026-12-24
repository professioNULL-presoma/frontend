import { useState } from 'react'
import type { Analysis, Finding, FindingCategory, RiskLevel } from '../api/analysis'
import { BottomCTA } from '../components/BottomCTA'
import { IssueCard } from '../components/IssueCard'
import { SegmentedControl } from '../components/SegmentedControl'
import { TopBar } from '../components/TopBar'
import './ResultScreen.css'

type Filter = 'ALL' | RiskLevel

const RISK_ORDER: Record<RiskLevel, number> = { CAUTION: 0, CHECK: 1, GOOD: 2 }
const CATEGORY_ORDER: Record<FindingCategory, number> = { MUST_KNOW: 0, DISCUSS: 1, MISSING: 2 }

/** 위험도 순, 같은 위험도 안에서는 구역 순 */
export const sortFindings = (findings: Finding[]) =>
  [...findings].sort(
    (a, b) =>
      RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel] ||
      CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category],
  )

type Props = {
  analysis: Analysis
  picked: string[]
  onPicksChange: (findingIds: string[]) => void
  onBack: () => void
  onShowQuestions: () => void
}

/** 06-1 전체 항목 (docs/design-harness.md 5-2절) */
export function AllFindingsView({
  analysis,
  picked,
  onPicksChange,
  onBack,
  onShowQuestions,
}: Props) {
  const [filter, setFilter] = useState<Filter>('ALL')
  const all = sortFindings(analysis.findings)
  const count = (r: RiskLevel) => all.filter((f) => f.riskLevel === r).length
  const shown = filter === 'ALL' ? all : all.filter((f) => f.riskLevel === filter)
  const toggle = (id: string) =>
    onPicksChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])

  return (
    <div className="result">
      <TopBar title="전체 항목" onBack={onBack} />
      <div className="result__all">
        <div className="result__headline">
          <h2 className="t-h3">분석한 항목 {all.length}개</h2>
          <p className="t-body-2 result__summary">주의·확인 항목부터 보여 드려요.</p>
        </div>
        <SegmentedControl<Filter>
          label="위험도"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: '전체', count: all.length },
            { value: 'CAUTION', label: '주의', count: count('CAUTION') },
            { value: 'CHECK', label: '확인', count: count('CHECK') },
            { value: 'GOOD', label: '양호', count: count('GOOD') },
          ]}
        />
        {shown.length === 0 ? (
          <p className="t-body-2 result__muted result__all-empty">이 위험도의 항목은 없어요.</p>
        ) : (
          <div className="result__all-list">
            {shown.map((f) => (
              <IssueCard
                key={f.id}
                finding={f}
                added={picked.includes(f.id)}
                onToggleQuestion={toggle}
              />
            ))}
          </div>
        )}
      </div>
      <BottomCTA onClick={onShowQuestions}>
        {picked.length > 0
          ? `집주인에게 물어볼 질문 ${picked.length}개 보기`
          : '집주인에게 물어볼 질문 보기'}
      </BottomCTA>
    </div>
  )
}
