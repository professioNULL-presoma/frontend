import { sha256 } from '@noble/hashes/sha256'
import { ApiError, request } from './client'

/**
 * 보증금 확인(체크리스트) API.
 * - 프론트 연동: harness docs/api.md "등기부 확인 API" (harness #7, backend #30)
 * - 결과 형식: harness docs/check.md v0.3 (법령·판례 근거는 harness #11)
 * 명세가 머지 전이라 기본은 목 응답으로 동작한다. 실제 서버는 VITE_USE_MOCK_CHECKS=false.
 */

export type UserCheckKey =
  'contract_party' | 'deposit_account' | 'tax_arrears' | 'landlord_hug_list'
export const USER_CHECK_KEYS: UserCheckKey[] = [
  'contract_party',
  'deposit_account',
  'tax_arrears',
  'landlord_hug_list',
]
/** 예 = true, 아니요 = false, 모름 = null. 모름을 false로 바꾸지 않는다 */
export type UserChecks = Record<UserCheckKey, boolean | null>

/** 1단계 입력값. 결과 응답에 주소가 없어서 화면이 들고 다닌다 */
export type CheckInput = {
  address: string
  deposit: number
  monthlyRent: number
  /** YYYY-MM-DD 전체 날짜 */
  contractDate: string
  /** 다른 임차인 보증금 합계. 모르면 null, 0은 "없음을 확인함" */
  otherDeposits: number | null
  userChecks: UserChecks
}

export type ItemId =
  | 'prior_mortgage'
  | 'title_restriction'
  | 'recent_transfer'
  | 'illegal_building'
  | 'jeonse_ratio'
  | 'guarantee_insurance'
  | 'senior_debt_ratio'
  | UserCheckKey
  | 'priority_repayment'
  | 'balance_day_registry'

export type LawRef = {
  law_name: string
  article: string
  title: string
  text: string
  effective_date: string | null
  url: string | null
}

export type CheckItem = {
  id: ItemId
  status: 'checked' | 'missing' | 'unreadable'
  /** checked 일 때만 true·false. 안내 항목은 항상 null */
  passed: boolean | null
  value?: number | null
  threshold?: number | null
  evidence?: string | null
  source?: string | null
  /** v0.3. 연결할 조문이 없으면 [] */
  law_refs?: LawRef[]
  /** 대법원 판례 사건번호. 참고 정보로만 보여 준다 */
  precedents?: string[]
}

export type Grade = '확인 양호' | '주의' | '확인 필요'

export type CheckResult = {
  items: CheckItem[]
  score: { checked: number; passed: number; missing: number }
  /** 등기부 항목을 하나도 확인하지 못하면 null (1단계) */
  grade: Grade | null
  notice: string
  registry_viewed_on?: string | null
  disclaimer: string
  engine_version?: string
}

export type CheckStatus = 'PROCESSING' | 'COMPLETED' | 'FAILED'

export type Check = {
  checkId: string
  status: CheckStatus
  result: CheckResult | null
  failure: { code: string; message: string } | null
}

export type CheckSummary = { checkId: string; status: CheckStatus; createdAt: string }
export type CheckPage = { items: CheckSummary[]; page: number; size: number; hasNext: boolean }

export class CheckError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'CheckError'
  }
}

const useMock = import.meta.env.VITE_USE_MOCK_CHECKS !== 'false'
/** 목 응답으로 동작하는지 (화면에서 데모 안내를 띄울 때 쓴다) */
export const isCheckMock = useMock

/** 3초마다 결과를 다시 물어본다 */
export const CHECK_POLL_MS = 3000

const MESSAGES: Record<number, string> = {
  400: '입력값을 다시 확인해 주세요.',
  404: '확인 결과를 찾을 수 없어요.',
  409: '동의 내용이 바뀌었거나 이미 다른 요청이 있어요. 다시 시도해 주세요.',
  413: '파일이 너무 커요. 20MB 이하 PDF를 올려 주세요.',
  415: 'PDF 파일만 올릴 수 있어요.',
  422: '등기부의 개인정보 가리기나 PDF 글자 상태를 확인해 주세요.',
  503: '지금은 확인을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.',
}

function toCheckError(e: unknown, fallback: string): unknown {
  if (!(e instanceof ApiError)) return e
  const code =
    e.status === 401
      ? 'UNAUTHORIZED'
      : e.status === 404
        ? 'CHECK_NOT_FOUND'
        : (e.code ?? `HTTP_${e.status}`)
  return new CheckError(code, MESSAGES[e.status] ?? fallback, e.status)
}

const auth = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` })

/** 응답이 공통 형식({ success, data })으로 감싸져 와도 풀어서 쓴다 (명세 확정 전) */
function unwrap<T>(body: T | { success: boolean; data: T }): T {
  return body && typeof body === 'object' && 'success' in body && 'data' in body
    ? body.data
    : (body as T)
}

function toRequestBody(input: CheckInput, uploadId: string | null) {
  return {
    ...(uploadId ? { uploadId } : {}),
    address: input.address,
    deposit: input.deposit,
    monthlyRent: input.monthlyRent,
    otherDeposits: input.otherDeposits,
    contractDate: input.contractDate,
    userChecks: input.userChecks,
  }
}

/** POST /v1/checks. uploadId 가 없으면 기본 확인(1단계), 있으면 등기부 상세 확인(2단계) */
export async function createCheck(
  input: CheckInput,
  accessToken: string,
  uploadId: string | null = null,
): Promise<{ checkId: string; status: CheckStatus }> {
  if (useMock) return mockCreate(input, uploadId)
  try {
    return unwrap(
      await request<{ checkId: string; status: CheckStatus }>('/v1/checks', {
        method: 'POST',
        headers: { ...auth(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify(toRequestBody(input, uploadId)),
      }),
    )
  } catch (e) {
    throw toCheckError(e, '확인을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }
}

/** GET /v1/checks/{checkId} */
export async function getCheck(checkId: string, accessToken: string): Promise<Check> {
  if (useMock) return mockGet(checkId)
  try {
    return unwrap(
      await request<Check>(`/v1/checks/${encodeURIComponent(checkId)}`, {
        headers: auth(accessToken),
      }),
    )
  } catch (e) {
    throw toCheckError(e, '확인 결과를 불러오지 못했어요.')
  }
}

/** GET /v1/checks?page=&size= 본인 기록 최신순 */
export async function listChecks(accessToken: string, page = 0, size = 20): Promise<CheckPage> {
  if (useMock) return mockList(page, size)
  try {
    return unwrap(
      await request<CheckPage>(`/v1/checks?page=${page}&size=${size}`, {
        headers: auth(accessToken),
      }),
    )
  } catch (e) {
    throw toCheckError(e, '내 확인 내역을 불러오지 못했어요.')
  }
}

export const MAX_REGISTRY_BYTES = 20_000_000

type UploadGrant = { uploadId: string; uploadUrl: string; fields: Record<string, string> }

/**
 * 가린 등기부 PDF 한 개를 올리고 uploadId 를 돌려준다.
 * POST /v1/uploads?purpose=registry → S3 presigned POST (fields 전체 + 마지막 file)
 */
export async function uploadRegistry(
  file: File,
  consentDocumentId: string,
  accessToken: string,
): Promise<string> {
  if (file.type !== 'application/pdf')
    throw new CheckError('INVALID_FILE_TYPE', 'PDF 파일만 올릴 수 있어요.')
  if (file.size === 0 || file.size > MAX_REGISTRY_BYTES)
    throw new CheckError('FILE_TOO_LARGE', '20MB 이하 PDF를 올려 주세요.')
  if (useMock) {
    await new Promise((r) => setTimeout(r, 600))
    return crypto.randomUUID()
  }
  let grant: UploadGrant
  try {
    const checksum = sha256(new Uint8Array(await file.arrayBuffer()))
    grant = unwrap(
      await request<UploadGrant>('/v1/uploads?purpose=registry', {
        method: 'POST',
        headers: { ...auth(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: file.name,
          fileType: file.type,
          fileSizeBytes: file.size,
          consentDocumentId,
          agreed: true,
          checksumSha256: btoa(String.fromCharCode(...checksum)),
        }),
      }),
    )
  } catch (e) {
    throw toCheckError(e, '등기부를 올리지 못했어요. 다시 시도해 주세요.')
  }
  const form = new FormData()
  for (const [name, value] of Object.entries(grant.fields)) form.append(name, value)
  form.append('file', file)
  // S3 에는 앱 토큰을 보내지 않는다
  const res = await fetch(grant.uploadUrl, { method: 'POST', body: form, credentials: 'omit' })
  if (!res.ok)
    throw new CheckError('UPLOAD_FAILED', '등기부를 올리지 못했어요. 다시 시도해 주세요.')
  return grant.uploadId
}

// ── 입력값 보관 ─────────────────────────────────────────────
// 결과 응답에 주소가 없어서, 이 브라우저 탭에서 입력한 값을 checkId 별로 들고 있는다.
const INPUT_KEY = 'jipsa.checkInputs'

function readInputs(): Record<string, CheckInput> {
  try {
    return JSON.parse(sessionStorage.getItem(INPUT_KEY) ?? '{}') as Record<string, CheckInput>
  } catch {
    return {}
  }
}

export function saveCheckInput(checkId: string, input: CheckInput) {
  sessionStorage.setItem(INPUT_KEY, JSON.stringify({ ...readInputs(), [checkId]: input }))
}

export function loadCheckInput(checkId: string): CheckInput | null {
  return readInputs()[checkId] ?? null
}

// ── 목 응답 ─────────────────────────────────────────────────
// 실제 서버처럼 접수 → 몇 초 뒤 완료로 바뀐다. 주소에 "실패"가 들어 있으면 실패로 끝난다.

type MockCheck = { summary: CheckSummary; input: CheckInput; uploadId: string | null; at: number }
const mockChecks: MockCheck[] = []
export const MOCK_CHECK_MS = 2500

/** 테스트용: 목 저장소를 비운다 */
export function resetMockChecks() {
  mockChecks.length = 0
}

async function mockCreate(input: CheckInput, uploadId: string | null) {
  await new Promise((r) => setTimeout(r, 300))
  const checkId = crypto.randomUUID()
  mockChecks.unshift({
    summary: { checkId, status: 'PROCESSING', createdAt: new Date().toISOString() },
    input,
    uploadId,
    at: Date.now(),
  })
  return { checkId, status: 'PROCESSING' as const }
}

async function mockGet(checkId: string): Promise<Check> {
  await new Promise((r) => setTimeout(r, 150))
  const c = mockChecks.find((x) => x.summary.checkId === checkId)
  if (!c) throw new CheckError('CHECK_NOT_FOUND', '확인 결과를 찾을 수 없어요.', 404)
  if (Date.now() - c.at < MOCK_CHECK_MS)
    return { checkId, status: 'PROCESSING', result: null, failure: null }
  if (c.input.address.includes('실패')) {
    c.summary.status = 'FAILED'
    return {
      checkId,
      status: 'FAILED',
      result: null,
      failure: { code: 'CHECK_FAILED', message: '확인을 완료하지 못했습니다.' },
    }
  }
  c.summary.status = 'COMPLETED'
  return {
    checkId,
    status: 'COMPLETED',
    result: mockResult(c.input, c.uploadId !== null),
    failure: null,
  }
}

async function mockList(page: number, size: number): Promise<CheckPage> {
  await new Promise((r) => setTimeout(r, 200))
  const all = mockChecks.map((c) => c.summary)
  return {
    items: all.slice(page * size, (page + 1) * size),
    page,
    size,
    hasNext: all.length > (page + 1) * size,
  }
}

const DISCLAIMER =
  '이 결과는 국토교통부, 주택도시보증공사(HUG) 등 공공기관 자료와 대법원 판례를 바탕으로 만든 확인 기준을 통과했는지 보여 주는 참고 정보입니다. 법률 자문이나 보증금 반환을 보장하지 않습니다. 계약 전 구체적인 판단은 대한법률구조공단(132), 전세피해지원센터 등 공공 상담기관이나 법률 전문가와 상담하세요.'

const LAW = (law_name: string, article: string, title: string, text: string): LawRef => ({
  law_name,
  article,
  title,
  text,
  effective_date: null,
  url: null,
})

/** 가상 테스트 물건 결과 (ai tests/fixtures 형식). 주소·금액은 가상이다 */
export function mockResult(input: CheckInput, withRegistry: boolean): CheckResult {
  const registry = (item: CheckItem): CheckItem =>
    withRegistry
      ? item
      : { id: item.id, status: 'missing', passed: null, law_refs: item.law_refs, precedents: [] }
  const items: CheckItem[] = [
    registry({
      id: 'prior_mortgage',
      status: 'checked',
      passed: true,
      evidence: '을구에 근저당 기록 없음',
      source: '등기사항전부증명서',
      law_refs: [LAW('주택임대차보호법', '제3조의2', '보증금의 회수', '(가상 예시 조문 본문)')],
      precedents: [],
    }),
    registry({
      id: 'title_restriction',
      status: 'checked',
      passed: true,
      evidence: '갑구에 신탁·압류·가압류·경매개시 기록 없음',
      source: '등기사항전부증명서',
      law_refs: [],
      precedents: [],
    }),
    registry({
      id: 'recent_transfer',
      status: 'checked',
      passed: false,
      evidence: '갑구 3번 소유권 이전 2026-10-15 접수',
      source: '등기사항전부증명서',
      law_refs: [LAW('주택임대차보호법', '제3조', '대항력 등', '(가상 예시 조문 본문)')],
      precedents: ['20XX다00000'],
    }),
    {
      id: 'illegal_building',
      status: 'checked',
      passed: true,
      evidence: '위반건축물 표시 없음, 용도 다세대주택',
      source: '건축물대장',
      law_refs: [LAW('건축법', '제79조', '위반 건축물 등에 대한 조치 등', '(가상 예시 조문 본문)')],
      precedents: [],
    },
    {
      id: 'jeonse_ratio',
      status: 'checked',
      passed: false,
      value: 0.82,
      threshold: 0.7,
      evidence: '보증금 1억 원, 매매 시세 1억 2,200만 원',
      source: '국토교통부 실거래가',
      law_refs: [],
      precedents: [],
    },
    {
      id: 'guarantee_insurance',
      status: 'checked',
      passed: true,
      value: 0.91,
      threshold: 1.26,
      evidence: '보증금 1억 원, 공시가격 1억 1,000만 원',
      source: 'HUG 전세보증금반환보증 가입 요건',
      law_refs: [],
      precedents: [],
    },
    registry({
      id: 'senior_debt_ratio',
      status: 'checked',
      passed: true,
      value: 0.91,
      threshold: 1.26,
      evidence: '채권최고액 없음, 선순위 보증금 없음',
      source: 'HUG 전세보증금반환보증 가입 요건',
      law_refs: [],
      precedents: [],
    }),
    ...USER_CHECK_KEYS.map((id): CheckItem => {
      const v = input.userChecks[id]
      return v == null
        ? { id, status: 'missing', passed: null, source: '사용자 직접 확인' }
        : {
            id,
            status: 'checked',
            passed: v,
            evidence: `사용자가 '${v ? '예' : '아니요'}'로 표시`,
            source: '사용자 직접 확인',
          }
    }),
    {
      id: 'priority_repayment',
      status: 'checked',
      passed: null,
      value: input.deposit,
      threshold: 85_000_000,
      evidence: '부산광역시(군 제외) 적용 기준 보증금 8,500만 원 이하, 한도 2,800만 원',
      source: '주택임대차보호법 시행령 제10조·제11조',
    },
    {
      id: 'balance_day_registry',
      status: 'checked',
      passed: null,
      evidence: '잔금을 치르기 직전에 등기부를 다시 떼어 새로 생긴 근저당·압류가 없는지 보세요.',
      source: '등기사항전부증명서',
    },
  ]
  const scored = items.filter(
    (i) => i.id !== 'priority_repayment' && i.id !== 'balance_day_registry',
  )
  const checked = scored.filter((i) => i.status === 'checked')
  const passed = checked.filter((i) => i.passed).length
  const missing = scored.length - checked.length
  const rate = checked.length ? passed / checked.length : 0
  const grade: Grade | null = !withRegistry
    ? null
    : checked.length < 6 || rate < 0.7
      ? '확인 필요'
      : rate === 1
        ? '확인 양호'
        : '주의'
  return {
    items,
    score: { checked: checked.length, passed, missing },
    grade,
    notice:
      `점수 대상 ${scored.length}개 중 ${checked.length}개를 확인했고 ${passed}개가 기준을 통과했습니다.` +
      (missing ? ` ${missing}개는 자료가 없거나 읽지 못해 확인하지 못했습니다.` : ''),
    registry_viewed_on: withRegistry ? '2026-12-18' : null,
    disclaimer: DISCLAIMER,
    engine_version: 'mock',
  }
}
