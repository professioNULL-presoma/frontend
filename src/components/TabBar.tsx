import { Icon } from './Icon'
import './TabBar.css'

export type Tab = 'home' | 'consult'

type Props = {
  active: Tab
  onHome: () => void
  onNew: () => void
  onConsult: () => void
}

/**
 * toss.md tab-bar: 하단 floating 탭바. 홈 · 새 분석(가운데) · 상담(준비 중) 3개.
 * 가운데 새 분석은 화면이 아니라 등록 화면으로 가는 동작이라 강조 버튼으로 둔다.
 */
export function TabBar({ active, onHome, onNew, onConsult }: Props) {
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      <button
        type="button"
        className="tabbar__item t-caption"
        aria-current={active === 'home' ? 'page' : undefined}
        onClick={onHome}
      >
        <Icon name="home" strokeWidth={active === 'home' ? 2 : 1.5} />홈
      </button>
      <button
        type="button"
        className="tabbar__item tabbar__item--new t-caption"
        aria-label="새 계약서 분석하기"
        onClick={onNew}
      >
        <span className="tabbar__plus">
          <Icon name="plus" size={22} strokeWidth={2} />
        </span>
        새 분석
      </button>
      <button
        type="button"
        className="tabbar__item t-caption"
        aria-current={active === 'consult' ? 'page' : undefined}
        onClick={onConsult}
      >
        <Icon name="chat" strokeWidth={active === 'consult' ? 2 : 1.5} />
        상담
      </button>
    </nav>
  )
}
