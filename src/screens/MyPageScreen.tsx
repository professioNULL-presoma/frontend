import { useState } from 'react'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import './MyPageScreen.css'

type Props = {
  nickname?: string
  onLogout: () => Promise<void>
  onSelect: (tab: Tab) => void
  onNew: () => void
}

/** 탭 · 마이페이지: 닉네임과 로그아웃 */
export function MyPageScreen({ nickname, onLogout, onSelect, onNew }: Props) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)
  async function handleLogout() {
    setLoggingOut(true)
    setLogoutFailed(false)
    try {
      await onLogout()
    } catch {
      setLogoutFailed(true)
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <TabLayout active="my" onSelect={onSelect} onNew={onNew}>
      <div className="my">
        <div className="my__profile">
          <span className="my__avatar">
            <Icon name="user" size={28} />
          </span>
          <h2 className="t-h3">{nickname ? `${nickname}님` : '내 정보'}</h2>
        </div>
        <Button variant="secondary" size="l" block disabled={loggingOut} onClick={handleLogout}>
          로그아웃
        </Button>
        {logoutFailed && <p role="alert">로그아웃하지 못했어요. 다시 시도해 주세요.</p>}
      </div>
    </TabLayout>
  )
}
