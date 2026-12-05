import { useCallback, useEffect, useRef, useState } from 'react'
import { clearSession, loadSession, saveSession, type LoginData, type Session } from './api/auth'
import {
  ContractError,
  prepareContractUpload,
  uploadContract,
  type ContractUpload,
  type MaskContractFiles,
} from './api/contracts'
import { AppShell } from './components/AppShell'
import { ServerStatus } from './components/ServerStatus'
import { AnalysisScreen } from './screens/AnalysisScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SignupScreen } from './screens/SignupScreen'
import { QuestionsScreen } from './screens/QuestionsScreen'
import { ResultScreen } from './screens/ResultScreen'
import { UploadScreen } from './screens/UploadScreen'

type Route =
  'login' | 'signup' | 'history' | 'upload' | 'result' | 'findings' | 'analysis' | 'questions'

const routes: Record<string, Route> = {
  '#/login': 'login',
  '#/signup': 'signup',
  '#/upload': 'upload',
}
const ANALYSIS_PREFIX = '#/analysis/'
const RESULT_PREFIX = '#/result/'
const QUESTIONS_PREFIX = '#/questions/'
const FINDINGS_PREFIX = '#/findings/'
/** 계약서 id가 붙는 화면: #/{prefix}{contractId} */
const ID_ROUTES: [prefix: string, route: Route][] = [
  [ANALYSIS_PREFIX, 'analysis'],
  [RESULT_PREFIX, 'result'],
  [FINDINGS_PREFIX, 'findings'],
  [QUESTIONS_PREFIX, 'questions'],
]
const readRoute = (hash: string): Route =>
  ID_ROUTES.find(([prefix]) => hash.startsWith(prefix) && hash.length > prefix.length)?.[1] ??
  routes[hash] ??
  'history'
/** #/analysis/{id}, #/result/{id}, #/findings/{id}, #/questions/{id} 의 id */
const readContractId = (hash: string) => decodeURIComponent(hash.replace(/^#\/\w+\//, ''))
const toAnalysis = (contractId: string) => `${ANALYSIS_PREFIX}${encodeURIComponent(contractId)}`
const toResult = (contractId: string) => `${RESULT_PREFIX}${encodeURIComponent(contractId)}`
const toQuestions = (contractId: string) => `${QUESTIONS_PREFIX}${encodeURIComponent(contractId)}`
const toFindings = (contractId: string) => `${FINDINGS_PREFIX}${encodeURIComponent(contractId)}`

const go = (hash: string) => {
  location.hash = hash
}
const goToAnalysis = (contractId: string) => go(toAnalysis(contractId))
const loginRequired = ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'AUTHENTICATION_REQUIRED', 'UNAUTHORIZED']
type PendingUpload = { selectedFiles: readonly File[]; upload: ContractUpload }
type Props = { maskContractFiles?: MaskContractFiles }

// 라우터 도입 전 임시 해시 라우팅: #/login 로그인, #/signup 회원가입, #/ 내역(홈), #/upload 계약서 등록,
// #/analysis/{id} 분석 진행·다시 찍기(05·05-1), #/result/{id} 결과(06), #/findings/{id} 전체 항목(06-1), #/questions/{id} 질문(07)
// 로그인하지 않았으면 어느 주소로 들어와도 로그인 화면을 보여준다.
export function App({ maskContractFiles }: Props = {}) {
  // 주소 전체를 상태로 둬서 #/analysis/a → #/analysis/b 처럼 같은 화면 안에서 바뀌어도 다시 그린다
  const [hash, setHash] = useState(() => location.hash)
  const route = readRoute(hash)
  const [session, setSession] = useState<Session | null>(loadSession)
  const [loginNotice, setLoginNotice] = useState<string>()
  const [registeredId, setRegisteredId] = useState<string>()
  const pendingUpload = useRef<PendingUpload | null>(null)
  const uploadInProgress = useRef(false)
  // 결과 화면(06)과 질문 화면(07)이 같이 쓰는 "고른 AI 질문". 계약서별로, 서버에 저장하지 않는다
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const setPicksFor = (contractId: string) => (ids: string[]) =>
    setPicks((p) => ({ ...p, [contractId]: ids }))

  useEffect(() => {
    const onHash = () => {
      const nextHash = location.hash
      const next = readRoute(nextHash)
      if (uploadInProgress.current && next !== 'upload') {
        go('#/upload')
        return
      }
      if (next !== 'upload') pendingUpload.current = null
      setHash(nextHash)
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
        accessToken={session.accessToken}
        onLoginRequired={() => {
          logout()
          go('#/login')
        }}
        onSubmit={async (files, consentDocumentId) => {
          if (uploadInProgress.current || readRoute(location.hash) !== 'upload') return
          uploadInProgress.current = true
          try {
            const previous = pendingUpload.current
            let upload: ContractUpload
            if (
              previous?.upload.consentDocumentId === consentDocumentId &&
              previous.selectedFiles.length === files.length &&
              files.every((file, index) => file === previous.selectedFiles[index])
            ) {
              upload = previous.upload
            } else {
              pendingUpload.current = null
              upload = await prepareContractUpload(files, consentDocumentId, maskContractFiles)
              pendingUpload.current = { selectedFiles: files, upload }
            }
            const { contractId } = await uploadContract(upload, session.accessToken)
            setRegisteredId(contractId)
            goToAnalysis(contractId)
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
        onOpen={(c) => go(toResult(c.id))}
        onTrack={(c) => go(toAnalysis(c.id))}
        onNew={() => {
          setRegisteredId(undefined)
          go('#/upload')
        }}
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
    ) : route === 'questions' ? (
      <QuestionsScreen
        key={readContractId(hash)}
        contractId={readContractId(hash)}
        accessToken={session.accessToken}
        picked={picks[readContractId(hash)] ?? []}
        onPicksChange={setPicksFor(readContractId(hash))}
        onBack={() => go(toResult(readContractId(hash)))}
        onUnauthorized={logout}
      />
    ) : (
      <ResultScreen
        key={readContractId(hash)}
        contractId={readContractId(hash)}
        accessToken={session.accessToken}
        // 06-1은 결과로, 06은 홈으로 돌아간다
        onBack={() => go(route === 'findings' ? toResult(readContractId(hash)) : '#/')}
        picked={picks[readContractId(hash)] ?? []}
        onPicksChange={setPicksFor(readContractId(hash))}
        onShowQuestions={() => go(toQuestions(readContractId(hash)))}
        view={route === 'findings' ? 'all' : 'summary'}
        onShowAll={() => go(toFindings(readContractId(hash)))}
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
