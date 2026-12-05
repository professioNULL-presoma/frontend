import type { ReactNode } from 'react'
import logoSymbol from '../assets/brand/logo-symbol.png'
import { TabBar, type Tab } from './TabBar'
import './TabLayout.css'

type Props = {
  active: Tab
  onSelect: (tab: Tab) => void
  onNew: () => void
  children: ReactNode
}

/**
 * 탭 화면 틀 (docs/design-harness.md 3절): 상단 로고(고정) · 본문 · 하단 탭바(고정).
 * 화면 높이에 맞추고, 본문 안에서 스크롤할 칸은 각 화면이 정한다.
 */
export function TabLayout({ active, onSelect, onNew, children }: Props) {
  return (
    <div className="tab-layout">
      <header className="tab-layout__top">
        <h1 className="tab-layout__brand">
          <img src={logoSymbol} alt="집사" width={40} height={40} />
        </h1>
      </header>
      <div className="tab-layout__body">{children}</div>
      <TabBar active={active} onSelect={onSelect} onNew={onNew} />
    </div>
  )
}
