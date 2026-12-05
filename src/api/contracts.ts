import { ApiError, request } from './client'

type UploadResult = { contractId: string }
type UploadGrant = {
  uploadId: string
  uploadUrl: string
  objectUrl: string
  headers: Record<string, string>
}
type UploadedFile = { uploadId: string; objectUrl: string; uploadOrder: number }
const preparedUpload = Symbol('preparedUpload')
export type MaskContractFiles = (files: readonly File[]) => Promise<readonly File[]>
export type ContractUpload = {
  readonly [preparedUpload]: true
  readonly filesToUpload: readonly File[]
  readonly consentDocumentId: string
  readonly uploaded: UploadedFile[]
}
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

// 계약서 연동은 인증과 별도로 전환한다.
const useMock = import.meta.env.VITE_USE_MOCK_CONTRACTS !== 'false'
export const isUploadDemo = import.meta.env.MODE === 'upload-demo'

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

export const MAX_FILE_BYTES = 20_000_000
const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf']

function validateFiles(files: readonly File[]) {
  if (files.length === 0 || files.some((file) => file.size === 0)) {
    throw new ContractError('INVALID_REQUEST', '비어 있지 않은 계약서 파일을 선택해 주세요.')
  }
  if (files.some((file) => !allowedTypes.includes(file.type))) {
    throw new ContractError('INVALID_FILE_TYPE', 'JPEG, PNG 또는 PDF 파일을 선택해 주세요.')
  }
  if (files.length > 1 && files.some((file) => file.type === 'application/pdf')) {
    throw new ContractError('INVALID_REQUEST', 'PDF 한 건 또는 사진 여러 장을 올려 주세요.')
  }
  if (files.some((file) => file.size > MAX_FILE_BYTES)) {
    throw new ContractError('FILE_TOO_LARGE', '파일 한 건당 20MB까지 올릴 수 있어요.')
  }
}

function createPreparedUpload(
  filesToUpload: readonly File[],
  consentDocumentId: string,
): ContractUpload {
  return {
    [preparedUpload]: true,
    filesToUpload: [...filesToUpload],
    consentDocumentId,
    uploaded: [],
  }
}

export async function prepareContractUpload(
  files: readonly File[],
  consentDocumentId: string,
  maskContractFiles?: MaskContractFiles,
): Promise<ContractUpload> {
  if (isUploadDemo) {
    validateFiles(files)
    return createPreparedUpload(files, consentDocumentId)
  }
  if (!maskContractFiles) {
    throw new ContractError('MASKING_UNAVAILABLE', '개인정보 가리기 기능을 준비 중이에요.')
  }
  validateFiles(files)

  let maskedFiles: readonly File[]
  try {
    maskedFiles = await maskContractFiles(files)
  } catch {
    throw new ContractError('MASKING_FAILED', '개인정보를 가리지 못했어요. 다시 시도해 주세요.')
  }
  if (
    !Array.isArray(maskedFiles) ||
    maskedFiles.length !== files.length ||
    maskedFiles.some((file) => !(file instanceof File) || files.includes(file))
  ) {
    throw new ContractError('MASKING_FAILED', '모든 파일의 개인정보 가리기를 완료해 주세요.')
  }
  validateFiles(maskedFiles)
  return createPreparedUpload(maskedFiles, consentDocumentId)
}

async function mockUpload(): Promise<UploadResult> {
  await new Promise((r) => setTimeout(r, 800))
  const contractId = crypto.randomUUID()
  mockContracts.unshift({
    id: contractId,
    title: null,
    processingStatus: 'UPLOADED',
    createdAt: new Date().toISOString(),
  })
  mockStartedAt.set(contractId, Date.now())
  return { contractId }
}

function post<T>(path: string, accessToken: string, body: unknown) {
  return request<T>(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function assertPrepared(upload: ContractUpload) {
  if (upload[preparedUpload] !== true) {
    throw new ContractError('MASKING_REQUIRED', '파일의 개인정보 가리기를 먼저 완료해 주세요.')
  }
}

/** 아직 안 올린 파일을 S3에 올린다. 이미 PUT이 끝난 파일은 재시도할 때 다시 올리지 않는다. */
async function putFiles(upload: ContractUpload, accessToken: string) {
  const { filesToUpload, consentDocumentId, uploaded } = upload
  for (const file of filesToUpload.slice(uploaded.length)) {
    const grant = await post<UploadGrant>('/v1/uploads', accessToken, {
      displayName: file.name,
      fileType: file.type,
      fileSizeBytes: file.size,
      consentDocumentId,
      agreed: true,
    })
    const response = await fetch(grant.uploadUrl, {
      method: 'PUT',
      headers: grant.headers,
      body: file,
      credentials: 'omit',
    })
    if (!response.ok)
      throw new ContractError('UPLOAD_FAILED', '파일을 올리지 못했어요. 다시 시도해 주세요.')
    uploaded.push({
      uploadId: grant.uploadId,
      objectUrl: grant.objectUrl,
      uploadOrder: uploaded.length + 1,
    })
  }
  return uploaded
}

function toUploadError(e: unknown, upload: ContractUpload): unknown {
  if (!(e instanceof ApiError)) return e
  const code = e.code ?? (e.status === 401 ? 'UNAUTHORIZED' : 'UPLOAD_FAILED')
  if (code === 'UPLOAD_EXPIRED' || code === 'UPLOAD_NOT_READY') upload.uploaded.length = 0
  return new ContractError(
    code,
    e.serverMessage ?? '계약서를 등록하지 못했어요. 다시 시도해 주세요.',
  )
}

export async function uploadContract(
  upload: ContractUpload,
  accessToken: string,
): Promise<UploadResult> {
  assertPrepared(upload)
  if (useMock) return mockUpload()

  try {
    const files = await putFiles(upload, accessToken)
    return await post<UploadResult>('/v1/contracts', accessToken, {
      title: '원룸 계약서',
      files,
      consentDocumentIds: [upload.consentDocumentId],
    })
  } catch (e) {
    throw toUploadError(e, upload)
  }
}

/** 다시 올릴 수 있는 상태 (backend: RETAKE_REQUIRED 또는 FAILED) */
export const canRetake = (s: ProcessingStatus) => s === 'RETAKE_REQUIRED' || s === 'FAILED'

async function mockRetake(contractId: string): Promise<UploadResult> {
  await new Promise((r) => setTimeout(r, 800))
  const c = mockContracts.find((x) => x.id === contractId)
  if (!c) throw new ContractError('CONTRACT_NOT_FOUND', '계약서를 찾을 수 없어요.')
  if (!canRetake(c.processingStatus)) {
    throw new ContractError('RETAKE_NOT_ALLOWED', '다시 올릴 수 있는 분석 상태가 아니에요.')
  }
  c.processingStatus = 'UPLOADED'
  mockStartedAt.set(c.id, Date.now())
  return { contractId }
}

/**
 * 같은 계약서에 다시 찍은 파일을 올린다 — POST /api/v1/contracts/{id}/analyses (backend #13).
 * 최신 분석 시도 id는 올리기 직전에 단건 조회로 받는다(오래된 화면에서 보내도 서버가 409로 막는다).
 * 단건 API가 없는 서버(시도 id를 모름)에서는 지금처럼 새 계약서로 올린다.
 */
export async function retakeContract(
  contractId: string,
  upload: ContractUpload,
  accessToken: string,
): Promise<UploadResult> {
  assertPrepared(upload)
  if (useMock) return mockRetake(contractId)

  const { analysisAttemptId } = await getContractStatus(contractId, accessToken)
  if (!analysisAttemptId) return uploadContract(upload, accessToken)
  try {
    const files = await putFiles(upload, accessToken)
    return await post<UploadResult>(
      `/v1/contracts/${encodeURIComponent(contractId)}/analyses`,
      accessToken,
      {
        previousAttemptId: analysisAttemptId,
        files,
        consentDocumentIds: [upload.consentDocumentId],
      },
    )
  } catch (e) {
    throw toUploadError(e, upload)
  }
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

/** 단건 상태 조회 결과. 목록에도 있는 값 + 단건 API에만 있는 값(목록에서 찾을 때는 비어 있다) */
export type ContractStatus = ContractSummary & {
  /** 최신 분석 시도. 재촬영 등록(POST /v1/contracts/{id}/analyses)에 쓴다 */
  analysisAttemptId?: string | null
  hasResult?: boolean
  /** RETAKE_REQUIRED일 때 다시 찍을 페이지 번호(1부터) */
  retakePages?: number[]
  /** FAILED일 때 사용자에게 보여 줄 수 있는 이유 */
  failure?: { code: string; message: string } | null
}

/** GET /api/v1/contracts/{id} 응답 (backend #13) */
type RawContractStatus = {
  contractId: string
  analysisAttemptId: string | null
  analysisStatus: ProcessingStatus
  hasResult: boolean
  createdAt: string
  failure: { code: string; message: string } | null
  retakePages: unknown
}

const MOCK_STATUS_EXTRA: Partial<Record<ProcessingStatus, Partial<ContractStatus>>> = {
  RETAKE_REQUIRED: { retakePages: [2] },
  FAILED: { failure: { code: 'OCR_FAILED', message: '사진에서 글자를 읽지 못했어요.' } },
}

/** 단건 API가 없는 서버용: 목록에서 찾는다 */
async function findInList(contractId: string, accessToken: string): Promise<ContractSummary> {
  const found = (await listContracts(accessToken)).find((c) => c.id === contractId)
  if (!found) throw new ContractError('CONTRACT_NOT_FOUND', '계약서를 찾을 수 없어요.')
  return found
}

/**
 * 계약서 하나의 현재 상태 — GET /api/v1/contracts/{id}.
 * 단건 API가 아직 배포되지 않은 서버에서는 목록에서 찾는다.
 * 경로가 없으면 코드 없는 404이거나, 백엔드 공통 오류 처리기의 404 NOT_FOUND가 온다.
 */
export async function getContractStatus(
  contractId: string,
  accessToken: string,
): Promise<ContractStatus> {
  if (useMock) {
    const found = await findInList(contractId, accessToken)
    return { ...found, ...MOCK_STATUS_EXTRA[found.processingStatus] }
  }
  let res: Envelope<RawContractStatus>
  try {
    res = await request<Envelope<RawContractStatus>>(
      `/v1/contracts/${encodeURIComponent(contractId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (e.status === 401) {
      throw new ContractError('UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.')
    }
    // CONTRACT_NOT_FOUND(없는 계약서)는 아래에서 그대로 알린다
    if (e.status === 404 && (!e.code || e.code === 'NOT_FOUND'))
      return findInList(contractId, accessToken)
    if (e.code) throw new ContractError(e.code, e.serverMessage ?? '계약서를 찾을 수 없어요.')
    throw e
  }
  if (!res.success) throw new ContractError(res.error.code, res.error.message)
  const d = res.data
  return {
    id: d.contractId,
    // 단건 응답에는 제목이 없다
    title: null,
    processingStatus: d.analysisStatus,
    createdAt: d.createdAt,
    analysisAttemptId: d.analysisAttemptId,
    hasResult: d.hasResult,
    retakePages: Array.isArray(d.retakePages)
      ? d.retakePages.filter((n): n is number => Number.isInteger(n) && n > 0)
      : [],
    failure: d.failure,
  }
}
