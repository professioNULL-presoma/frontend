import type { CheckSummary, CheckInput } from './checks'

type MockCheck = { summary: CheckSummary; input: CheckInput; uploadId: string | null; at: number }
type Pending = { body: string; consentId: string; uploadId: string }
type Saved = { input: CheckInput; detailed: boolean }
const key = 'jipsa.checkInputs'

// 로그인 단위로 교체한다. 이전 요청의 늦은 응답은 새 세션에 쓸 수 없다.
function newSession() {
  return {
    submitting: false,
    pending: new WeakMap<File, Pending>(),
    mockChecks: [] as MockCheck[],
    inputs: new Map<string, Saved>(),
  }
}
let active = newSession()
export function checkSession() {
  return active
}

export function clearCheckSession() {
  active = newSession()
  sessionStorage.removeItem(key)
}

function readInputs(): Map<string, Saved> {
  if (active.inputs.size) return active.inputs
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    // 구 버전의 계정 미구분 주소는 다시 사용하지 않는다.
    if (stored?.version === 2 && Array.isArray(stored.entries)) {
      active.inputs = new Map(stored.entries)
    } else if (stored) sessionStorage.removeItem(key)
  } catch {
    // 탭 저장소가 제한된 브라우저에서도 접수 성공을 실패로 바꾸지 않는다.
  }
  return active.inputs
}

export function saveCheckInput(checkId: string, input: CheckInput, detailed = false) {
  const inputs = readInputs()
  inputs.set(checkId, { input, detailed })
  try {
    sessionStorage.setItem(key, JSON.stringify({ version: 2, entries: [...inputs] }))
  } catch {
    // 세션 내 메모리만 사용한다.
  }
}

export function loadCheckInput(checkId: string): CheckInput | null {
  return readInputs().get(checkId)?.input ?? null
}

export function isDetailedCheck(checkId: string): boolean | undefined {
  return readInputs().get(checkId)?.detailed
}
