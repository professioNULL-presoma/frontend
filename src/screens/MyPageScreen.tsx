import { useCallback, useState, type FormEvent } from 'react'
import { AuthError } from '../api/auth'
import { BottomSheet } from '../components/BottomSheet'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import { TextField } from '../components/TextField'
import './MyPageScreen.css'

type Props = {
  nickname?: string
  onLogout: () => Promise<void>
  /** 비밀번호가 틀리면 AuthError 를 던진다 */
  onWithdraw: (password: string) => Promise<void>
  onSelect: (tab: Tab) => void
  onNew: () => void
}

/** 탭 · 마이페이지: 닉네임, 로그아웃, 회원 탈퇴 */
export function MyPageScreen({ nickname, onLogout, onWithdraw, onSelect, onNew }: Props) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)
  const [withdrawError, setWithdrawError] = useState<string | null>(null)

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

  // BottomSheet 는 onClose 가 바뀌면 포커스를 닫기 버튼으로 옮기므로 고정한다
  const closeWithdraw = useCallback(() => {
    if (withdrawing) return
    setWithdrawOpen(false)
    setPassword('')
    setWithdrawError(null)
  }, [withdrawing])

  async function handleWithdraw(e?: FormEvent) {
    e?.preventDefault()
    if (!password || withdrawing) return
    setWithdrawing(true)
    setWithdrawError(null)
    try {
      await onWithdraw(password)
    } catch (error) {
      setWithdrawError(
        error instanceof AuthError ? error.message : '탈퇴하지 못했어요. 다시 시도해 주세요.',
      )
      setWithdrawing(false)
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
        <button
          type="button"
          className="my__withdraw t-body-3"
          onClick={() => setWithdrawOpen(true)}
        >
          회원 탈퇴
        </button>
      </div>
      <BottomSheet
        open={withdrawOpen}
        title="회원 탈퇴"
        onClose={closeWithdraw}
        footer={
          <Button
            size="xl"
            block
            type="submit"
            form="withdraw-form"
            disabled={!password || withdrawing}
          >
            {withdrawing ? '탈퇴하는 중…' : '탈퇴하기'}
          </Button>
        }
      >
        <form id="withdraw-form" className="my__withdraw-form" onSubmit={handleWithdraw}>
          <p className="t-body-2">
            탈퇴하면 체크리스트 확인 기록(입력한 주소와 결과)과 로그인 정보가 삭제되고 되돌릴 수
            없어요. 같은 이메일로 다시 가입할 수 있어요.
          </p>
          <TextField
            label="비밀번호 확인"
            type="password"
            name="current-password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={withdrawError ?? undefined}
            disabled={withdrawing}
          />
        </form>
      </BottomSheet>
    </TabLayout>
  )
}
