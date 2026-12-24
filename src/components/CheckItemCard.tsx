import { useId, useState } from 'react'
import type { CheckItem } from '../api/checks'
import {
  ITEM_LABEL,
  formatValue,
  itemState,
  lawPrecedentUrl,
  unknownReason,
  type ItemState,
} from '../data/checklist'
import { Badge, type Tone } from './Badge'
import { Icon } from './Icon'
import './CheckItemCard.css'

const STATE: Record<ItemState, { tone: Tone; label: string }> = {
  pass: { tone: 'safe', label: '기준 통과' },
  fail: { tone: 'warning', label: '기준 미통과' },
  unknown: { tone: 'neutral', label: '확인 못 함' },
}

/**
 * 체크리스트 항목 한 줄 (docs/design-harness.md 5-4).
 * 배지 · 이름 · 값, 근거(evidence), 출처(source), 관련 법령·판례(접기).
 */
export function CheckItemCard({ item }: { item: CheckItem }) {
  const state = itemState(item)
  const { tone, label } = STATE[state]
  const value = state === 'unknown' ? null : formatValue(item)
  const name = ITEM_LABEL[item.id] ?? item.id
  return (
    <li className="check-item">
      <Badge tone={tone} icon={state === 'unknown' ? 'info' : undefined}>
        {label}
      </Badge>
      <div className="check-item__head">
        <h4 className="t-title-2">{name}</h4>
        {value && (
          <span className={`check-item__value t-label-m tabular check-item__value--${state}`}>
            {value}
          </span>
        )}
      </div>
      <p className="t-body-2 check-item__evidence">
        {state === 'unknown' ? unknownReason(item) : item.evidence}
      </p>
      {item.source && <p className="t-caption check-item__source">{item.source}</p>}
      <LegalRefs item={item} />
    </li>
  )
}

/** 관련 법령·판례. 둘 다 비어 있으면 영역을 숨긴다 */
export function LegalRefs({ item }: { item: CheckItem }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const laws = item.law_refs ?? []
  const cases = item.precedents ?? []
  const count = laws.length + cases.length
  if (count === 0) return null
  return (
    <div className="legal">
      <button
        type="button"
        className="legal__toggle t-label-m"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        관련 법령·판례 {count}
        <Icon name="chevronDown" size={18} strokeWidth={2} className="legal__chevron" />
      </button>
      {open && (
        <div id={panelId} className="legal__panel">
          {laws.map((law) => (
            <div key={`${law.law_name}${law.article}`} className="legal__law">
              <p className="t-label-m">
                {law.law_name} {law.article} ({law.title})
              </p>
              {law.effective_date && (
                <p className="t-caption legal__note">
                  시행일 {law.effective_date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3')}
                </p>
              )}
              <p className="t-body-3 legal__text">{law.text}</p>
              {law.url && (
                <a
                  className="legal__link t-label-s"
                  href={law.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  국가법령정보센터에서 보기
                  <Icon name="external" size={12} strokeWidth={2} />
                </a>
              )}
            </div>
          ))}
          {cases.length > 0 && (
            <ul className="legal__cases">
              {cases.map((no) => (
                <li key={no}>
                  <span className="legal__ref t-caption">참고</span>
                  <a
                    className="legal__link t-label-s"
                    href={lawPrecedentUrl(no)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    대법원 {no} 판례
                    <Icon name="external" size={12} strokeWidth={2} />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {cases.length > 0 && (
            <p className="t-caption legal__note">
              판례는 참고 정보예요. 이 집의 결과를 판단하는 근거가 아니에요.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
