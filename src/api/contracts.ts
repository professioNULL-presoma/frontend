import { ApiError, request } from './client'

/**
 * POST /contracts — harness/docs/api.md 기준 (현재 "설계 중").
 * multipart/form-data, 필드 `file`. 여러 페이지는 같은 필드명으로 순서대로 붙인다(명세 확정 필요).
 */
export type UploadResult = { contractId: string; status: 'PROCESSING' }
type Envelope<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

export class ContractError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ContractError'
  }
}

// 계약서 API는 백엔드에서 아직 작업 중(feat/4, feat/5)이라 인증과 따로 켠다.
const useMock = import.meta.env.VITE_USE_MOCK_CONTRACTS !== 'false'

/**
 * contracts.processing_status. backend V1 마이그레이션의 6종 +
 * V2(feat/5-contract-results)에서 추가된 RETAKE_REQUIRED.
 */
export type ProcessingStatus =
  | 'UPLOADED'
  | 'OCR_PROCESSING'
  | 'EXTRACTING'
  | 'REVIEWING'
  | 'RETAKE_REQUIRED'
  | 'COMPLETED'
  | 'FAILED'

/** GET /contracts 목록 한 줄. 응답 상세는 명세 확정 전 가정. */
export type ContractSummary = {
  id: string
  title: string | null
  processingStatus: ProcessingStatus
  /** ISO 8601 */
  createdAt: string
}

// 목 응답용 메모리 저장소 (새로고침하면 처음 상태로 돌아간다)
const mockContracts: ContractSummary[] = [
  {
    id: '00000000-0000-4000-8000-000000000004',
    title: '부산 해운대구 투룸',
    processingStatus: 'RETAKE_REQUIRED',
    createdAt: '2026-11-22T09:05:00+09:00',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    title: '부산 금정구 원룸',
    processingStatus: 'COMPLETED',
    createdAt: '2026-11-20T14:12:00+09:00',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    title: '부산 남구 오피스텔',
    processingStatus: 'FAILED',
    createdAt: '2026-11-18T10:40:00+09:00',
  },
]

/** 테스트용: 목 저장소를 비우거나 채운다 */
export function setMockContracts(list: ContractSummary[]) {
  mockContracts.splice(0, mockContracts.length, ...list)
  mockStartedAt.clear()
}

// 목 응답에서 방금 올린 계약서는 시간이 지나면 단계가 넘어간다 (실제로는 서버가 바꾼다)
const mockStartedAt = new Map<string, number>()
const MOCK_STEPS: [afterMs: number, status: ProcessingStatus][] = [
  [9000, 'COMPLETED'],
  [6000, 'REVIEWING'],
  [3500, 'EXTRACTING'],
  [1000, 'OCR_PROCESSING'],
]
function advanceMockContracts(now = Date.now()) {
  for (const c of mockContracts) {
    const started = mockStartedAt.get(c.id)
    if (started === undefined) continue
    const step = MOCK_STEPS.find(([after]) => now - started >= after)
    if (step) c.processingStatus = step[1]
  }
}

/** 목 응답 기준. 실제 제한은 백엔드와 맞춰야 한다. */
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024
const isAllowed = (f: File) => f.type.startsWith('image/') || f.type === 'application/pdf'

async function mockUpload(files: File[]): Promise<Envelope<UploadResult>> {
  await new Promise((r) => setTimeout(r, 800))
  if (!files.every(isAllowed)) {
    return {
      success: false,
      data: null,
      error: { code: 'INVALID_FILE_TYPE', message: '사진이나 PDF만 올릴 수 있어요.' },
    }
  }
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_BYTES) {
    return {
      success: false,
      data: null,
      error: { code: 'FILE_TOO_LARGE', message: '파일이 너무 커요. 20MB 이하로 올려주세요.' },
    }
  }
  const contractId = crypto.randomUUID()
  mockContracts.unshift({
    id: contractId,
    title: null,
    processingStatus: 'UPLOADED',
    createdAt: new Date().toISOString(),
  })
  mockStartedAt.set(contractId, Date.now())
  return { success: true, data: { contractId, status: 'PROCESSING' }, error: null }
}

export async function uploadContract(files: File[], accessToken: string): Promise<UploadResult> {
  let res: Envelope<UploadResult>
  if (useMock) {
    res = await mockUpload(files)
  } else {
    const body = new FormData()
    files.forEach((f) => body.append('file', f))
    try {
      res = await request<Envelope<UploadResult>>('/contracts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body,
      })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        throw new ContractError('UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.')
      }
      throw e
    }
  }
  if (!res.success) throw new ContractError(res.error.code, res.error.message)
  return res.data
}

/** GET /contracts — 내 계약서 목록, 최신순 */
export async function listContracts(accessToken: string): Promise<ContractSummary[]> {
  let res: Envelope<ContractSummary[]>
  if (useMock) {
    await new Promise((r) => setTimeout(r, 500))
    advanceMockContracts()
    res = { success: true, data: mockContracts.map((c) => ({ ...c })), error: null }
  } else {
    try {
      res = await request<Envelope<ContractSummary[]>>('/contracts', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        throw new ContractError('UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.')
      }
      throw e
    }
  }
  if (!res.success) throw new ContractError(res.error.code, res.error.message)
  return res.data
}

/** 분석이 끝나서 더 기다릴 필요가 없는 상태 */
export const isSettled = (s: ProcessingStatus) =>
  s === 'COMPLETED' || s === 'FAILED' || s === 'RETAKE_REQUIRED'

/**
 * 계약서 하나의 현재 상태.
 * 명세(harness docs/api.md)에 계약서 하나만 조회하는 API가 없어서 GET /contracts 목록에서 찾는다.
 * 백엔드에 단건 조회가 생기면 이 함수만 바꾸면 된다.
 */
export async function getContractStatus(
  contractId: string,
  accessToken: string,
): Promise<ContractSummary> {
  const found = (await listContracts(accessToken)).find((c) => c.id === contractId)
  if (!found) throw new ContractError('CONTRACT_NOT_FOUND', '계약서를 찾을 수 없어요.')
  return found
}
