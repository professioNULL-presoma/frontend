import { useCallback, useEffect, useState } from 'react'
import { clearSession, loadSession, saveSession, type LoginData, type Session } from './api/auth'
import { ContractError, uploadContract } from './api/contracts'
import { AppShell } from './components/AppShell'
import { ServerStatus } from './components/ServerStatus'
import { AnalysisScreen } from './screens/AnalysisScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SignupScreen } from './screens/SignupScreen'
import { ResultScreen } from './screens/ResultScreen'
import { UploadScreen } from './screens/UploadScreen'

type Route = 'login' | 'signup' | 'history' | 'upload' | 'result' | 'analysis'

const routes: Record<string, Route> = {
  '#/login': 'login',
  '#/signup': 'signup',
  '#/upload': 'upload',
}
const ANALYSIS_PREFIX = '#/analysis/'
const RESULT_PREFIX = '#/result/'
const readRoute = (hash: string): Route =>
  hash.startsWith(ANALYSIS_PREFIX)
    ? 'analysis'
    : hash.startsWith(RESULT_PREFIX) && hash.length > RESULT_PREFIX.length
      ? 'result'
      : (routes[hash] ?? 'history')
/** #/analysis/{contractId}, #/result/{contractId} 의 id */
const readContractId = (hash: string) => decodeURIComponent(hash.replace(/^#\/\w+\//, ''))
const toAnalysis = (contractId: string) => `${ANALYSIS_PREFIX}${encodeURIComponent(contractId)}`
const toResult = (contractId: string) => `${RESULT_PREFIX}${encodeURIComponent(contractId)}`

const go = (hash: string) => {
  location.hash = hash
}

// 라우터 도입 전 임시 해시 라우팅: #/login 로그인, #/signup 회원가입, #/ 내역(홈), #/upload 계약서 등록,
// #/analysis/{id} 분석 진행·다시 찍기(05·05-1), #/result/{id} 결과(06)
// 로그인하지 않았으면 어느 주소로 들어와도 로그인 화면을 보여준다.
export function App() {
  // 주소 전체를 상태로 둬서 #/analysis/a → #/analysis/b 처럼 같은 화면 안에서 바뀌어도 다시 그린다
  const [hash, setHash] = useState(() => location.hash)
  const route = readRoute(hash)
  const [session, setSession] = useState<Session | null>(loadSession)

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash)
      document.querySelector('main')?.scrollTo(0, 0)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setSession(null)
  }, [])

  const onAuthed = (data: LoginData) => {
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
        onLoggedIn={onAuthed}
        onSignup={() => go('#/signup')}
      />
    ) : route === 'upload' ? (
      <UploadScreen
        onSubmit={async (files) => {
          let contractId: string
          try {
            ;({ contractId } = await uploadContract(files, session.accessToken))
          } catch (e) {
            if (e instanceof ContractError && e.code === 'UNAUTHORIZED') logout()
            // 서버가 준 안내 문구만 그대로 보여주고, 네트워크·서버 오류는 사용자용 문구로 바꾼다
            throw e instanceof ContractError
              ? e
              : new Error('업로드하지 못했어요. 잠시 후 다시 시도해 주세요.')
          }
          // 분석은 서버에서 비동기로 진행된다 → 05 진행 화면에서 상태를 본다
          go(toAnalysis(contractId))
        }}
        onBack={() => go('#/')}
      />
    ) : route === 'history' || route === 'signup' ? (
      <HistoryScreen
        accessToken={session.accessToken}
        nickname={session.nickname}
        onOpen={(c) => go(toResult(c.id))}
        onTrack={(c) => go(toAnalysis(c.id))}
        onNew={() => go('#/upload')}
        onLogout={logout}
        onUnauthorized={logout}
      />
    ) : route === 'analysis' ? (
      <AnalysisScreen
        key={readContractId(hash)}
        contractId={readContractId(hash)}
        accessToken={session.accessToken}
        onCompleted={(id) => go(toResult(id))}
        onRetake={() => go('#/upload')}
        onHome={() => go('#/')}
        onUnauthorized={logout}
      />
    ) : (
      <ResultScreen
        key={readContractId(hash)}
        contractId={readContractId(hash)}
        accessToken={session.accessToken}
        onBack={() => go('#/')}
        // 아직 결과가 없으면 진행 화면에서 기다린다 (뒤로 가기로 이 주소에 다시 오지 않게 바꿔 끼운다)
        onNotReady={(id) => location.replace(toAnalysis(id))}
        onUnauthorized={logout}
      />
    )

  return (
    <>
      {import.meta.env.DEV && <ServerStatus />}
      <AppShell>{screen}</AppShell>
    </>
  )
}
