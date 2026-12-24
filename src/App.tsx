import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clearSession,
  loadSession,
  revokeSession,
  saveSession,
  withdraw,
  type LoginData,
  type Session,
} from './api/auth'
import { refreshSession } from './api/client'
import { loadSavedLogin, SESSION_UPDATED } from './api/session'
import {
  ContractError,
  checkRetake,
  prepareContractUpload,
  retakeContract,
  uploadContract,
  type ContractUpload,
  type MaskContractFiles,
  type RetakeMode,
} from './api/contracts'
import {
  CheckError,
  createCheck,
  loadCheckInput,
  saveCheckInput,
  submitRegistryCheck,
  checkMode,
  type CheckInput,
} from './api/checks'
import { clearCheckSession, checkSession } from './api/checkSession'
import { MaskingSheet, type MaskRequest } from './components/MaskingSheet'
import { AppShell } from './components/AppShell'
import { ServerStatus } from './components/ServerStatus'
import { AnalysisScreen } from './screens/AnalysisScreen'
import { TAB_HASH, type Tab } from './components/TabBar'
import { CheckResultScreen } from './screens/CheckResultScreen'
import { ChecklistInputScreen } from './screens/ChecklistInputScreen'
import { ChecklistTabScreen } from './screens/ChecklistTabScreen'
import { ComingSoonScreen } from './screens/ComingSoonScreen'
import { MyPageScreen } from './screens/MyPageScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SignupScreen } from './screens/SignupScreen'
import { QuestionsScreen } from './screens/QuestionsScreen'
import { RegistryUploadScreen } from './screens/RegistryUploadScreen'
import { ResultScreen } from './screens/ResultScreen'
import { UploadScreen } from './screens/UploadScreen'

type Route =
  | 'login'
  | 'signup'
  | 'history'
  | 'upload'
  | 'result'
  | 'findings'
  | 'analysis'
  | 'questions'
  | 'consult'
  | 'checklists'
  | 'checklist'
  | 'checkResult'
  | 'checkRegistry'
  | 'my'

const routes: Record<string, Route> = {
  '#/login': 'login',
  '#/signup': 'signup',
  '#/upload': 'upload',
  '#/consult': 'consult',
  '#/checklists': 'checklists',
  // 혜택 탭은 없앴다. 예전 주소로 들어오면 체크리스트 탭으로 보낸다
  '#/benefits': 'checklists',
  '#/checklist': 'checklist',
  '#/my': 'my',
}
const ANALYSIS_PREFIX = '#/analysis/'
/** #/retake/{contractId}: 같은 계약서에 다시 찍어 올리기 (업로드 화면을 같이 쓴다) */
const RETAKE_PREFIX = '#/retake/'
const RESULT_PREFIX = '#/result/'
const QUESTIONS_PREFIX = '#/questions/'
const FINDINGS_PREFIX = '#/findings/'
/** 계약서 id가 붙는 화면: #/{prefix}{contractId} */
const ID_ROUTES: [prefix: string, route: Route][] = [
  [ANALYSIS_PREFIX, 'analysis'],
  // 다시 올리기는 업로드 화면을 같이 쓴다
  [RETAKE_PREFIX, 'upload'],
  [RESULT_PREFIX, 'result'],
  [FINDINGS_PREFIX, 'findings'],
  [QUESTIONS_PREFIX, 'questions'],
]
/** #/checklist/{checkId} 결과(08-1), #/checklist/{checkId}/registry 등기부로 상세 확인(08-3) */
const CHECK_PATH = /^#\/checklist\/([^/]+)(\/registry)?$/
const readCheck = (hash: string) => {
  const m = CHECK_PATH.exec(hash)
  return m?.[1] ? { checkId: decodeURIComponent(m[1]), registry: !!m[2] } : null
}
const toCheck = (checkId: string) => `#/checklist/${encodeURIComponent(checkId)}`
const readRoute = (hash: string): Route => {
  const check = readCheck(hash)
  if (check) return check.registry ? 'checkRegistry' : 'checkResult'
  return readBaseRoute(hash)
}
const readBaseRoute = (hash: string): Route =>
  ID_ROUTES.find(([prefix]) => hash.startsWith(prefix) && hash.length > prefix.length)?.[1] ??
  routes[hash] ??
  'history'
const readRetakeId = (hash: string) =>
  hash.startsWith(RETAKE_PREFIX) ? decodeURIComponent(hash.slice(RETAKE_PREFIX.length)) : null
const toRetake = (contractId: string) => `${RETAKE_PREFIX}${encodeURIComponent(contractId)}`
/** 다시 올리기가 막히면(이미 분석 중, 다른 곳에서 먼저 올림, 올릴 수 없는 상태) 진행 화면에서 지금 상태를 본다 */
const retakeConflicts = ['ANALYSIS_IN_PROGRESS', 'ANALYSIS_ATTEMPT_CHANGED', 'RETAKE_NOT_ALLOWED']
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
type PendingUpload = { target: string; selectedFiles: readonly File[]; upload: ContractUpload }
type Props = { maskContractFiles?: MaskContractFiles }

// 라우터 도입 전 임시 해시 라우팅: #/login 로그인, #/signup 회원가입, #/ 내역(홈), #/upload 계약서 등록,
// 하단 탭: #/consult 상담(준비 중), #/checklists 체크리스트(08-2), #/my 마이페이지,
// #/checklist 체크리스트 입력(08), #/checklist/{id} 결과(08-1), #/checklist/{id}/registry 등기부로 상세 확인(08-3),
// #/retake/{id} 같은 계약서 다시 올리기,
// #/analysis/{id} 분석 진행·다시 찍기(05·05-1), #/result/{id} 결과(06), #/findings/{id} 전체 항목(06-1), #/questions/{id} 질문(07)
// 로그인하지 않았으면 어느 주소로 들어와도 로그인 화면을 보여준다.
export function App({ maskContractFiles }: Props = {}) {
  // 주소 전체를 상태로 둬서 #/analysis/a → #/analysis/b 처럼 같은 화면 안에서 바뀌어도 다시 그린다
  const [hash, setHash] = useState(() => location.hash)
  const route = readRoute(hash)
  const isCheckRoute = ['checklists', 'checklist', 'checkResult', 'checkRegistry'].includes(route)
  const [session, setSession] = useState<Session | null>(loadSession)
  const [resuming, setResuming] = useState(() => !loadSession() && !!loadSavedLogin())
  const [loginNotice, setLoginNotice] = useState<string>()
  const [registeredId, setRegisteredId] = useState<string>()
  const [review, setReview] = useState<MaskRequest>()
  const reviewFiles: MaskContractFiles = (files) =>
    new Promise((resolve, reject) => {
      let settled = false
      setReview({
        files,
        finish: (masked) => {
          // 닫은 시트의 PDF 생성이 나중에 끝나도 다음 검토를 닫지 않는다.
          if (settled) return
          settled = true
          setReview(undefined)
          if (masked === 'reset')
            reject(new ContractError('MASKING_RESET', '파일을 다시 선택해 주세요.'))
          else if (masked) resolve(masked)
          else reject(new ContractError('MASKING_CANCELLED', '전송을 취소했어요.'))
        },
      })
    })
  const pendingUpload = useRef<PendingUpload | null>(null)
  const uploadInProgress = useRef(false)
  // 결과 화면(06)과 질문 화면(07)이 같이 쓰는 "고른 AI 질문". 계약서별로, 서버에 저장하지 않는다
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const setPicksFor = (contractId: string) => (ids: string[]) =>
    setPicks((p) => ({ ...p, [contractId]: ids }))
  // 체크리스트 입력 화면(08)에 미리 채울 값 (실패한 확인을 다시 할 때)
  const [checkDraft, setCheckDraft] = useState<{
    owner: ReturnType<typeof checkSession>
    input: CheckInput | null
  } | null>(null)
  const retakeModes = useRef<Record<string, RetakeMode>>({})
  // 다시 올리기 화면이 열릴 때 부른다: 같은 계약서로 올라가는지 확인해 두고, 올릴 때 그대로 쓴다
  const checkCurrentRetake = async (): Promise<RetakeMode> => {
    const id = readRetakeId(location.hash)
    const token = loadSession()?.accessToken
    if (id === null || !token) return 'same'
    const mode = await checkRetake(id, token)
    retakeModes.current[id] = mode
    return mode
  }
  // 올리는 중에 다른 주소로 가려 하면 올리던 주소(#/upload 또는 #/retake/{id})로 되돌린다
  const routeVersion = useRef(0)
  const uploadHash = useRef('#/upload')

  useEffect(() => {
    const onHash = () => {
      const nextHash = location.hash
      const next = readRoute(nextHash)
      // 올리는 중에는 다른 화면도, 다른 계약서의 다시 올리기 화면도 열지 않는다
      if (uploadInProgress.current && nextHash !== uploadHash.current) {
        go(uploadHash.current)
        return
      }
      if (next !== 'upload') pendingUpload.current = null
      routeVersion.current++
      setHash(nextHash)
      document.querySelector('main')?.scrollTo(0, 0)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const sync = () => {
      const current = loadSession()
      if (!current) {
        clearCheckSession()
        setCheckDraft(null)
      }
      setSession(current)
    }
    if (!loadSession()) clearCheckSession()
    window.addEventListener(SESSION_UPDATED, sync)
    window.addEventListener('storage', sync)
    let cancelled = false
    const saved = loadSavedLogin()
    if (saved && !loadSession()) {
      void refreshSession(saved.sessionId)
        .then((token) => {
          if (!cancelled && !token && loadSavedLogin()?.sessionId === saved.sessionId) {
            clearSession(saved.sessionId)
          }
        })
        .catch(() => {
          if (!cancelled) setLoginNotice('로그인 상태를 확인하지 못했어요. 다시 로그인해 주세요.')
        })
        .finally(() => {
          if (!cancelled) setResuming(false)
        })
    } else {
      void Promise.resolve().then(() => {
        if (!cancelled) setResuming(false)
      })
    }
    return () => {
      cancelled = true
      window.removeEventListener(SESSION_UPDATED, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const logout = useCallback(() => {
    pendingUpload.current = null
    setRegisteredId(undefined)
    clearSession()
    setCheckDraft(null)
    setSession(null)
  }, [])
  const startNew = () => {
    setRegisteredId(undefined)
    go('#/upload')
  }
  const selectTab = (tab: Tab) => go(TAB_HASH[tab])

  /** 체크리스트 API 오류: 401이면 다시 로그인, 아니면 화면이 보여 줄 오류로 던진다 */
  const checkFailed = (e: unknown): never => {
    if (e instanceof CheckError && e.code === 'UNAUTHORIZED') {
      setLoginNotice('로그인이 만료됐어요. 다시 로그인해 주세요.')
      logout()
      go('#/login')
    }
    throw e instanceof Error ? e : new Error('잠시 후 다시 시도해 주세요.')
  }
  const startCheck = async (
    input: CheckInput,
    token: string,
    registry?: { file: File; consentId: string },
  ) => {
    const owner = checkSession()
    const current = () => owner === checkSession() && !!loadSession()
    if (!current() || hash !== location.hash) return
    if (owner.submitting)
      throw new CheckError(
        'SUBMITTING',
        '앞선 요청을 접수하고 있어요. 내 확인 내역을 확인해 주세요.',
      )
    const version = routeVersion.current
    owner.submitting = true
    try {
      const { checkId } = registry
        ? await submitRegistryCheck(input, registry.file, registry.consentId, token)
        : await createCheck(input, token)
      if (!current()) return
      saveCheckInput(checkId, input, !!registry)
      if (hash === location.hash && version === routeVersion.current) go(toCheck(checkId))
    } catch (error) {
      if (current()) checkFailed(error)
    } finally {
      owner.submitting = false
    }
  }

  const onAuthed = (data: LoginData) => {
    setLoginNotice(undefined)
    setCheckDraft(null)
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
        key={readRetakeId(hash) ?? 'new'}
        retake={readRetakeId(hash) !== null}
        checkRetake={readRetakeId(hash) === null ? undefined : checkCurrentRetake}
        accessToken={session.accessToken}
        onLoginRequired={() => {
          logout()
          go('#/login')
        }}
        onSubmit={async (files, consentDocumentId) => {
          if (uploadInProgress.current || readRoute(location.hash) !== 'upload') return
          const retakeId = readRetakeId(location.hash)
          const target = retakeId ?? 'new'
          uploadInProgress.current = true
          uploadHash.current = location.hash || '#/upload'
          try {
            const previous = pendingUpload.current
            let upload: ContractUpload
            if (
              previous?.target === target &&
              previous.upload.consentDocumentId === consentDocumentId &&
              previous.selectedFiles.length === files.length &&
              files.every((file, index) => file === previous.selectedFiles[index])
            ) {
              upload = previous.upload
            } else {
              pendingUpload.current = null
              upload = await prepareContractUpload(
                files,
                consentDocumentId,
                maskContractFiles ?? reviewFiles,
              )
              pendingUpload.current = { target, selectedFiles: files, upload }
            }
            const { contractId } = retakeId
              ? await retakeContract(retakeId, upload, session.accessToken, {
                  // 화면에서 "새 계약서로 추가돼요"를 보여 준 경우에만 새로 만든다
                  allowNew: retakeModes.current[retakeId] === 'new',
                })
              : await uploadContract(upload, session.accessToken)
            setRegisteredId(contractId)
            goToAnalysis(contractId)
          } catch (e) {
            if (retakeId && e instanceof ContractError && retakeConflicts.includes(e.code)) {
              uploadInProgress.current = false
              pendingUpload.current = null
              goToAnalysis(retakeId)
              return
            }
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
        onRetry={(contract) => go(toRetake(contract.id))}
        onNew={startNew}
        onSelectTab={selectTab}
        onUnauthorized={logout}
      />
    ) : route === 'consult' ? (
      <ComingSoonScreen
        active="consult"
        icon="chat"
        heading="전문가 상담은 준비 중이에요"
        description={'분석 결과를 보고 더 궁금한 점을\n전문가에게 물어볼 수 있게 준비하고 있어요.'}
        onSelect={selectTab}
        onNew={startNew}
      />
    ) : isCheckRoute && checkMode === 'disabled' ? (
      <ComingSoonScreen
        active="checklist"
        icon="chat"
        heading="체크리스트 연결을 준비하고 있어요"
        description="연결을 마치면 여기서 보증금 확인을 시작할 수 있어요."
        onSelect={selectTab}
        onNew={startNew}
      />
    ) : route === 'checklists' ? (
      <ChecklistTabScreen
        accessToken={session.accessToken}
        onStart={() => {
          setCheckDraft(null)
          go('#/checklist')
        }}
        onOpen={(id) => go(toCheck(id))}
        onNew={startNew}
        onSelectTab={selectTab}
        onUnauthorized={logout}
      />
    ) : route === 'checklist' ? (
      <ChecklistInputScreen
        initial={checkDraft?.owner === checkSession() ? checkDraft.input : null}
        onBack={() => go('#/checklists')}
        onSubmit={(input) => startCheck(input, session.accessToken)}
      />
    ) : route === 'checkResult' ? (
      <CheckResultScreen
        key={readCheck(hash)?.checkId}
        checkId={readCheck(hash)?.checkId ?? ''}
        accessToken={session.accessToken}
        input={loadCheckInput(readCheck(hash)?.checkId ?? '')}
        onBack={() => go('#/checklists')}
        onRegistry={() => go(`${hash}/registry`)}
        onRetry={() => {
          setCheckDraft({
            owner: checkSession(),
            input: loadCheckInput(readCheck(hash)?.checkId ?? ''),
          })
          go('#/checklist')
        }}
        onUnauthorized={logout}
      />
    ) : route === 'checkRegistry' ? (
      <RegistryUploadScreen
        key={readCheck(hash)?.checkId}
        input={loadCheckInput(readCheck(hash)?.checkId ?? '')}
        accessToken={session.accessToken}
        onBack={() => go(toCheck(readCheck(hash)?.checkId ?? ''))}
        onRestart={() => {
          setCheckDraft(null)
          go('#/checklist')
        }}
        onLoginRequired={() => {
          logout()
          go('#/login')
        }}
        onSubmit={async (file, consentDocumentId) => {
          const input = loadCheckInput(readCheck(hash)?.checkId ?? '')
          if (input)
            await startCheck(input, session.accessToken, { file, consentId: consentDocumentId })
        }}
      />
    ) : route === 'my' ? (
      <MyPageScreen
        nickname={session.nickname}
        onLogout={async () => {
          if (session.sessionId) await revokeSession(session.sessionId)
          logout()
          go('#/')
        }}
        onWithdraw={async (password) => {
          await withdraw(session.accessToken, password)
          logout()
          go('#/')
        }}
        onSelect={selectTab}
        onNew={startNew}
      />
    ) : route === 'analysis' ? (
      <AnalysisScreen
        key={readContractId(hash)}
        contractId={readContractId(hash)}
        accessToken={session.accessToken}
        onCompleted={(id) => go(toResult(id))}
        onRetake={() => go(toRetake(readContractId(hash)))}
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
      {import.meta.env.DEV && !isCheckRoute && <ServerStatus />}
      <AppShell key={session?.sessionId ?? (session ? 'signed-in' : 'signed-out')}>
        {session && isCheckRoute && checkMode === 'mock' && (
          <p className="shell__mock t-body-3" role="status">
            모의 확인 · 업로드와 결과 모두 가상 예시예요
          </p>
        )}
        {resuming ? <p role="status">로그인 상태를 확인하고 있어요.</p> : screen}
      </AppShell>
      {review && <MaskingSheet {...review} />}
    </>
  )
}
