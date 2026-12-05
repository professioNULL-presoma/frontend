import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import './MyPageScreen.css'

type Props = {
  nickname?: string
  onLogout: () => void
  onSelect: (tab: Tab) => void
  onNew: () => void
}

/** 탭 · 마이페이지: 닉네임과 로그아웃 */
export function MyPageScreen({ nickname, onLogout, onSelect, onNew }: Props) {
  return (
    <TabLayout active="my" onSelect={onSelect} onNew={onNew}>
      <div className="my">
        <div className="my__profile">
          <span className="my__avatar">
            <Icon name="user" size={28} />
          </span>
          <h2 className="t-h3">{nickname ? `${nickname}님` : '내 정보'}</h2>
        </div>
        <Button variant="secondary" size="l" block onClick={onLogout}>
          로그아웃
        </Button>
      </div>
    </TabLayout>
  )
}
