import { sha256 } from '@noble/hashes/sha256'
import { checkSession } from './checkSession'
export { loadCheckInput, saveCheckInput, isDetailedCheck } from './checkSession'
import { ApiError, request } from './client'

/**
 * 보증금 확인(체크리스트) API.
 * - 프론트 연동: harness docs/api.md "등기부 확인 API" (harness #7, backend #30)
 * - 결과 형식: harness docs/check.md v0.3 (법령·판례 근거는 harness #11)
 * 인증·동의·체크리스트의 실행 환경이 일치할 때만 접수한다.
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
  /** 등기부 세 항목을 모두 확인하지 못하면 상세 확인도 null */
  grade: Grade | null
  notice: string
  registry_viewed_on?: string | null
  disclaimer: string
  engine_version?: string
}

export type CheckStatus = 'PROCESSING' | 'COMPLETED' | 'FAILED'

export type Check = {
  address?: string | null
  checkId: string
  status: CheckStatus
  result: CheckResult | null
  failure: { code: string; message: string } | null
}

export type CheckSummary = {
  checkId: string
  status: CheckStatus
  createdAt: string
  address?: string | null
}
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

export function resolveCheckMode(
  env: Pick<
    ImportMetaEnv,
    'DEV' | 'VITE_USE_MOCK_CHECKS' | 'VITE_USE_MOCK_API' | 'VITE_USE_MOCK_CONTRACTS'
  >,
) {
  const {
    DEV,
    VITE_USE_MOCK_CHECKS: checks,
    VITE_USE_MOCK_API: auth = 'true',
    VITE_USE_MOCK_CONTRACTS: consent = 'true',
  } = env
  if (checks === 'false' && auth === 'false' && consent === 'false') return 'live'
  if (DEV && checks === 'true' && auth === 'true' && consent === 'true') return 'mock'
  return 'disabled'
}

export const checkMode = resolveCheckMode(import.meta.env)
function isMockCheck() {
  if (checkMode === 'disabled')
    throw new CheckError('NOT_CONFIGURED', '체크리스트 연결을 준비하고 있어요.')
  return checkMode === 'mock'
}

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
  if (e instanceof CheckError) return e
  if (!(e instanceof ApiError)) return new CheckError('NETWORK', fallback)
  const messages: Record<string, string> = {
    CONSENT_VERSION_CHANGED: '동의 내용이 바뀌었어요. 최신 내용을 확인하고 다시 동의해 주세요.',
    CONSENT_REQUIRED: '등기부 처리 동의를 다시 확인해 주세요.',
    UPLOAD_EXPIRED: '전송 기한이 지났어요. 상세 확인을 다시 눌러 사본을 올려 주세요.',
    UPLOAD_ALREADY_USED: '이미 사용한 사본이에요. 내 확인 내역부터 확인해 주세요.',
    UPLOAD_MISMATCH: '전송한 사본이 일치하지 않아요. PDF를 다시 골라 주세요.',
  }
  const code =
    e.status === 401
      ? 'UNAUTHORIZED'
      : e.status === 404
        ? 'CHECK_NOT_FOUND'
        : (e.code ?? `HTTP_${e.status}`)
  return new CheckError(code, messages[code] ?? MESSAGES[e.status] ?? fallback, e.status)
}

const auth = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` })

/** 응답이 공통 형식({ success, data })으로 감싸져 와도 풀어서 쓴다 (명세 확정 전) */
function unwrap<T>(body: T | { success: boolean; data: T }): T {
  if (body && typeof body === 'object' && 'success' in body) {
    if (!body.success || !('data' in body) || !body.data)
      throw new CheckError('INVALID_RESPONSE', '서버 응답을 확인할 수 없어요. 다시 시도해 주세요.')
    return body.data
  }
  return body as T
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
  if (isMockCheck()) return mockCreate(input, uploadId)
  try {
    const receipt = unwrap(
      await request<{ checkId: string; status: CheckStatus }>('/v1/checks', {
        method: 'POST',
        headers: { ...auth(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify(toRequestBody(input, uploadId)),
      }),
    )
    if (!receipt?.checkId || !['PROCESSING', 'COMPLETED', 'FAILED'].includes(receipt.status))
      throw new CheckError('INVALID_RECEIPT', '접수 결과를 확인하지 못했어요. 다시 시도해 주세요.')
    return receipt
  } catch (e) {
    throw toCheckError(e, '확인을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }
}

/** GET /v1/checks/{checkId} */
export async function getCheck(checkId: string, accessToken: string): Promise<Check> {
  if (isMockCheck()) return mockGet(checkId)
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
  if (isMockCheck()) return mockList(page, size)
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
  if (!consentDocumentId.trim())
    throw new CheckError('CONSENT_REQUIRED', '등기부 처리 동의를 다시 확인해 주세요.')
  if (file.type !== 'application/pdf')
    throw new CheckError('INVALID_FILE_TYPE', 'PDF 파일만 올릴 수 있어요.')
  if (file.size === 0 || file.size > MAX_REGISTRY_BYTES)
    throw new CheckError('FILE_TOO_LARGE', '20MB 이하 PDF를 올려 주세요.')
  if (isMockCheck()) {
    await new Promise((r) => setTimeout(r, 600))
    return crypto.randomUUID()
  }
  const owner = checkSession()
  function assertActive() {
    if (owner !== checkSession()) throw new CheckError('SESSION_CHANGED', '로그인이 변경됐어요.')
  }
  let grant: UploadGrant
  try {
    const checksum = sha256(new Uint8Array(await file.arrayBuffer()))
    assertActive()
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
  assertActive()
  if (!grant?.uploadId || !grant.uploadUrl || !grant.fields)
    throw new CheckError('INVALID_GRANT', '업로드 정보를 확인하지 못했어요. 다시 시도해 주세요.')
  const form = new FormData()
  for (const [name, value] of Object.entries(grant.fields)) form.append(name, value)
  form.append('file', file)
  // S3 에는 앱 토큰을 보내지 않는다
  const res = await fetch(grant.uploadUrl, {
    method: 'POST',
    body: form,
    credentials: 'omit',
  }).catch(() => null)
  if (!res?.ok)
    throw new CheckError('UPLOAD_FAILED', '등기부를 올리지 못했어요. 다시 시도해 주세요.')
  return grant.uploadId
}

/** 전송 성공 후 접수 응답만 끊기면 이전 uploadId로 기존 접수를 찾는다. */
export async function submitRegistryCheck(
  input: CheckInput,
  file: File,
  consentId: string,
  token: string,
) {
  const owner = checkSession()
  const previous = owner.pending.get(file)
  const body = JSON.stringify(toRequestBody(input, null))
  const reuse = previous?.consentId === consentId && previous.body === body
  const uploadId = reuse ? previous.uploadId : await uploadRegistry(file, consentId, token)
  if (owner !== checkSession()) throw new CheckError('SESSION_CHANGED', '로그인이 변경됐어요.')
  owner.pending.set(file, { body, consentId, uploadId })
  try {
    const receipt = await createCheck(input, token, uploadId)
    owner.pending.delete(file)
    return receipt
  } catch (error) {
    if (
      error instanceof CheckError &&
      error.status &&
      [400, 401, 403, 404, 409, 413, 415, 422].includes(error.status)
    ) {
      owner.pending.delete(file)
      throw error
    }
    if (error instanceof CheckError && error.status === 503) throw error
    throw new CheckError(
      'RECEIPT_UNKNOWN',
      '접수 결과를 확인하지 못했어요. 상세 확인을 다시 누르면 올린 사본으로 접수를 확인해요.',
    )
  }
}

// 모의 응답은 현재 로그인에서만 유지한다.
export const MOCK_CHECK_MS = 2500

/** 테스트용: 목 저장소를 비운다 */
export function resetMockChecks() {
  checkSession().mockChecks.length = 0
}

async function mockCreate(input: CheckInput, uploadId: string | null) {
  const { mockChecks } = checkSession()
  await new Promise((r) => setTimeout(r, 300))
  const checkId = crypto.randomUUID()
  mockChecks.unshift({
    summary: {
      checkId,
      status: 'PROCESSING',
      createdAt: new Date().toISOString(),
      address: input.address.trim(),
    },
    input,
    uploadId,
    at: Date.now(),
  })
  return { checkId, status: 'PROCESSING' as const }
}

async function mockGet(checkId: string): Promise<Check> {
  const { mockChecks } = checkSession()
  await new Promise((r) => setTimeout(r, 150))
  const c = mockChecks.find((x) => x.summary.checkId === checkId)
  if (!c) throw new CheckError('CHECK_NOT_FOUND', '확인 결과를 찾을 수 없어요.', 404)
  if (Date.now() - c.at < MOCK_CHECK_MS)
    return {
      checkId,
      address: c.summary.address,
      status: 'PROCESSING',
      result: null,
      failure: null,
    }
  if (c.input.address.includes('실패')) {
    c.summary.status = 'FAILED'
    return {
      checkId,
      address: c.summary.address,
      status: 'FAILED',
      result: null,
      failure: { code: 'CHECK_FAILED', message: '확인을 완료하지 못했습니다.' },
    }
  }
  c.summary.status = 'COMPLETED'
  return {
    checkId,
    address: c.summary.address,
    status: 'COMPLETED',
    result: mockResult(c.input, c.uploadId !== null),
    failure: null,
  }
}

async function mockList(page: number, size: number): Promise<CheckPage> {
  const { mockChecks } = checkSession()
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
      law_refs: [],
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
      law_refs: [],
      precedents: [],
    }),
    {
      id: 'illegal_building',
      status: 'checked',
      passed: true,
      evidence: '위반건축물 표시 없음, 용도 다세대주택',
      source: '건축물대장',
      law_refs: [],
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
      passed: input.deposit <= 120_000_000,
      value: input.deposit,
      threshold: 120_000_000,
      evidence: '가상 예시 한도 1억 2천만 원과 입력한 보증금을 비교했어요.',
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
            evidence:
              id === 'landlord_hug_list'
                ? `HUG 조회에서 보증사고 이력이 ${v ? '없음' : '있음'}을 직접 확인`
                : `사용자가 '${v ? '예' : '아니요'}'로 표시`,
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
    : input.userChecks.landlord_hug_list === false || checked.length < 6 || rate < 0.7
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
