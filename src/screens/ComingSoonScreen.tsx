import { Icon, type IconName } from '../components/Icon'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import './ComingSoonScreen.css'

type Props = {
  active: Tab
  icon: IconName
  /** "○○은 준비 중이에요" 처럼 조사까지 넣은 한 문장 */
  heading: string
  description: string
  onSelect: (tab: Tab) => void
  onNew: () => void
}

/** 탭에 자리만 잡아 둔 준비 중 서비스 (docs/design-harness.md 5절) */
export function ComingSoonScreen({ active, icon, heading, description, onSelect, onNew }: Props) {
  return (
    <TabLayout active={active} onSelect={onSelect} onNew={onNew}>
      <div className="soon">
        <span className="soon__icon">
          <Icon name={icon} size={28} />
        </span>
        <h2 className="t-title-1">{heading}</h2>
        <p className="t-body-2 soon__muted">{description}</p>
      </div>
    </TabLayout>
  )
}
