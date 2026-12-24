import { useId, useState } from 'react'
import type { Finding, RiskLevel } from '../api/analysis'
import { Badge, type Tone } from './Badge'
import { Button } from './Button'
import { Icon } from './Icon'
import './IssueCard.css'

/** 위험도 → 배지. 주의(빨강)·확인(주황)·양호(초록) */
export const RISK_BADGE: Record<RiskLevel, { tone: Tone; label: string }> = {
  CAUTION: { tone: 'warning', label: '주의' },
  CHECK: { tone: 'caution', label: '확인' },
  GOOD: { tone: 'safe', label: '양호' },
}

type Props = {
  finding: Finding
  defaultExpanded?: boolean
  added: boolean
  onToggleQuestion: (id: string) => void
}

const evidenceLabel = (clauseLabel: string | null, page: number | null) =>
  clauseLabel ?? (page ? `${page}쪽` : null)

/**
 * 조항 카드: 헤더 전체가 펼침 버튼.
 * 펼치면 원문 근거, 할 수 있는 행동, "질문에 추가" 버튼이 나온다.
 */
export function IssueCard({ finding, defaultExpanded = false, added, onToggleQuestion }: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const panelId = useId()
  const badge = RISK_BADGE[finding.riskLevel]
  const hasEvidence = finding.evidence.length > 0

  return (
    <article className="issue-card">
      <Badge tone={badge.tone}>{badge.label}</Badge>
      <h3 className="issue-card__heading">
        <button
          type="button"
          className="issue-card__toggle"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
        >
          <span className="t-title-2">{finding.title}</span>
          <Icon name="chevronDown" className={`issue-card__chevron${expanded ? ' is-open' : ''}`} />
        </button>
      </h3>
      {finding.explanation && <p className="t-body-2 issue-card__desc">{finding.explanation}</p>}

      {expanded ? (
        <div id={panelId} className="issue-card__panel">
          {hasEvidence ? (
            finding.evidence.map((e, i) => {
              const where = evidenceLabel(e.clauseLabel, e.page)
              return (
                <figure key={i} className="issue-card__quote">
                  <figcaption className="t-caption">
                    계약서 원문{where ? ` · ${where}` : ''}
                  </figcaption>
                  <blockquote className="t-body-2">“{e.text}”</blockquote>
                </figure>
              )
            })
          ) : (
            <p className="t-body-3 issue-card__none">계약서에서 관련 내용을 찾지 못했어요.</p>
          )}
          {finding.actions.length > 0 && (
            <div className="issue-card__actions">
              <p className="t-label-m">이렇게 해 보세요</p>
              <ul>
                {finding.actions.map((a) => (
                  <li key={a} className="t-body-2">
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {finding.question && (
            <Button
              variant="secondary"
              size="m"
              aria-pressed={added}
              onClick={() => onToggleQuestion(finding.id)}
            >
              <Icon name={added ? 'check' : 'plus'} size={20} strokeWidth={2} />
              {added ? '질문에 추가됨' : '질문에 추가'}
            </Button>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="issue-card__more t-label-m"
          aria-controls={panelId}
          onClick={() => setExpanded(true)}
        >
          {hasEvidence ? '원문 근거 보기' : '자세히 보기'}
          <Icon name="chevronRight" size={16} strokeWidth={2} />
        </button>
      )}
    </article>
  )
}
