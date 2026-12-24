import './SegmentedControl.css'

type Option<T extends string> = { value: T; label: string; count?: number }

type Props<T extends string> = {
  /** 묶음 이름 (스크린리더) */
  label: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}

/** toss.md segmented-control: grey-100 트랙, 고른 칸은 흰 바탕 + shadow-1. 하나만 고른다. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            className={`segmented__item ${on ? 't-label-m' : 't-label-s'}`}
            aria-pressed={on}
            aria-label={o.count === undefined ? undefined : `${o.label} ${o.count}개`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
            {o.count !== undefined && <span className="segmented__count tabular">{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
