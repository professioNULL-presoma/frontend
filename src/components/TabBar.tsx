import { Icon, type IconName } from './Icon'
import './TabBar.css'

export type Tab = 'home' | 'consult' | 'checklist' | 'my'

/** 탭 화면 주소. App 의 해시 라우팅과 같게 둔다 */
export const TAB_HASH: Record<Tab, string> = {
  home: '#/',
  consult: '#/consult',
  checklist: '#/checklists',
  my: '#/my',
}

type Props = {
  active: Tab
  onSelect: (tab: Tab) => void
  onNew: () => void
}

const item = (tab: Tab, label: string, icon: IconName) => ({ tab, label, icon })
const LEFT = [item('home', '홈', 'home'), item('consult', '상담', 'chat')]
const RIGHT = [item('checklist', '체크리스트', 'checklist'), item('my', '마이페이지', 'user')]

/**
 * toss.md tab-bar(floating) · docs/design-harness.md 5절.
 * 홈 · 상담 · 새 분석(가운데) · 체크리스트 · 마이페이지. 가운데 새 분석은 화면이 아니라 등록 화면으로 가는 동작이라 파랗게 강조한다.
 */
export function TabBar({ active, onSelect, onNew }: Props) {
  const tabButton = ({ tab, label, icon }: ReturnType<typeof item>) => {
    const on = active === tab
    return (
      <button
        key={tab}
        type="button"
        className="tabbar__item t-caption"
        aria-current={on ? 'page' : undefined}
        onClick={() => onSelect(tab)}
      >
        <Icon name={icon} strokeWidth={on ? 2 : 1.5} />
        {label}
      </button>
    )
  }
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      {LEFT.map(tabButton)}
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
      {RIGHT.map(tabButton)}
    </nav>
  )
}
