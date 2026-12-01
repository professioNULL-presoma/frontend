import { useCallback, useEffect, useRef, useState } from 'react'
import { clearSession, loadSession, saveSession, type LoginData, type Session } from './api/auth'
import { ContractError, uploadContract, type ContractUpload } from './api/contracts'
import { AppShell } from './components/AppShell'
import { ServerStatus } from './components/ServerStatus'
import { mockAnalysisResult } from './data/analysisResult'
import { HistoryScreen } from './screens/HistoryScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SignupScreen } from './screens/SignupScreen'
import { ResultScreen } from './screens/ResultScreen'
import { UploadScreen } from './screens/UploadScreen'

type Route = 'login' | 'signup' | 'history' | 'upload' | 'result'

const routes: Record<string, Route> = {
  '#/login': 'login',
  '#/signup': 'signup',
  '#/upload': 'upload',
  '#/result': 'result',
}
const readRoute = (): Route => routes[location.hash] ?? 'history'

const go = (hash: string) => {
  location.hash = hash
}
const loginRequired = ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'AUTHENTICATION_REQUIRED', 'UNAUTHORIZED']

// 라우터 도입 전 임시 해시 라우팅: #/login 로그인, #/signup 회원가입, #/ 내역(홈), #/upload 계약서 등록, #/result 결과
// 로그인하지 않았으면 어느 주소로 들어와도 로그인 화면을 보여준다.
export function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  const [session, setSession] = useState<Session | null>(loadSession)
  const [loginNotice, setLoginNotice] = useState<string>()
  const [registeredId, setRegisteredId] = useState<string>()
  const pendingUpload = useRef<ContractUpload | null>(null)
  const uploadInProgress = useRef(false)

  useEffect(() => {
    const onHash = () => {
      const next = readRoute()
      if (uploadInProgress.current && next !== 'upload') {
        go('#/upload')
        return
      }
      if (next !== 'upload') pendingUpload.current = null
      setRoute(next)
      document.querySelector('main')?.scrollTo(0, 0)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const logout = useCallback(() => {
    pendingUpload.current = null
    setRegisteredId(undefined)
    clearSession()
    setSession(null)
  }, [])

  const onAuthed = (data: LoginData) => {
    setLoginNotice(undefined)
    saveSession(data)
    setSession(loadSession())
    go('#/')
  }

  const screen =
    route === 'signup' && !session ? (
      <SignupScreen onBack={() => go('#/login')} onSignedUp={onAuthed} />
    ) : !session || route === 'login' ? (
      <LoginScreen
        showMockHint={import.meta.env.VITE_USE_MOCK_API !== 'false'}
        notice={loginNotice}
        onLoggedIn={onAuthed}
        onSignup={() => go('#/signup')}
      />
    ) : route === 'upload' ? (
      <UploadScreen
        onSubmit={async (files, consentDocumentId) => {
          if (uploadInProgress.current || readRoute() !== 'upload') return
          uploadInProgress.current = true
          const previous = pendingUpload.current
          const upload =
            previous?.consentDocumentId === consentDocumentId &&
            previous.files.length === files.length &&
            files.every((file, index) => file === previous.files[index])
              ? previous
              : { files, consentDocumentId, uploaded: [] }
          pendingUpload.current = upload
          try {
            const { contractId } = await uploadContract(upload, session.accessToken)
            setRegisteredId(contractId)
            go('#/')
          } catch (e) {
            if (e instanceof ContractError && loginRequired.includes(e.code)) {
              setLoginNotice('로그인이 만료됐어요. 다시 로그인해 주세요.')
              logout()
              go('#/login')
            }
            throw e instanceof ContractError
              ? e
              : new Error('업로드하지 못했어요. 잠시 후 다시 시도해 주세요.')
          } finally {
            uploadInProgress.current = false
          }
        }}
        onBack={() => go('#/')}
      />
    ) : route === 'history' || route === 'signup' ? (
      <HistoryScreen
        accessToken={session.accessToken}
        nickname={session.nickname}
        registeredId={registeredId}
        // TODO: 분석 결과 API(GET /contracts/{id}/analysis) 연결 전까지 결과는 목데이터
        onOpen={() => go('#/result')}
        onNew={() => {
          setRegisteredId(undefined)
          go('#/upload')
        }}
        onLogout={logout}
        onUnauthorized={logout}
      />
    ) : (
      <ResultScreen result={mockAnalysisResult} onBack={() => go('#/')} />
    )

  return (
    <>
      {import.meta.env.DEV && <ServerStatus />}
      <AppShell>{screen}</AppShell>
    </>
  )
}
