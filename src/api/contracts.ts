import { ApiError, request } from './client'

type UploadResult = { contractId: string }
type UploadGrant = {
  uploadId: string
  uploadUrl: string
  objectUrl: string
  headers: Record<string, string>
}
type UploadedFile = { uploadId: string; objectUrl: string; uploadOrder: number }
export type ContractUpload = {
  files: File[]
  consentDocumentId: string
  uploaded: UploadedFile[]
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
}

export const MAX_FILE_BYTES = 20_000_000
const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf']

function validateFiles(files: File[]) {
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

async function mockUpload(): Promise<UploadResult> {
  await new Promise((r) => setTimeout(r, 800))
  const contractId = crypto.randomUUID()
  mockContracts.unshift({
    id: contractId,
    title: null,
    processingStatus: 'REVIEWING',
    createdAt: new Date().toISOString(),
  })
  return { contractId }
}

function post<T>(path: string, accessToken: string, body: unknown) {
  return request<T>(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function uploadContract(
  upload: ContractUpload,
  accessToken: string,
): Promise<UploadResult> {
  const { files, consentDocumentId, uploaded } = upload
  validateFiles(files)
  if (useMock) return mockUpload()

  try {
    // 이미 PUT이 끝난 파일은 같은 계약서 제출을 재시도할 때 다시 올리지 않는다.
    for (const file of files.slice(uploaded.length)) {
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
    return await post<UploadResult>('/v1/contracts', accessToken, {
      title: '원룸 계약서',
      files: uploaded,
      consentDocumentIds: [consentDocumentId],
    })
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    const code = e.code ?? (e.status === 401 ? 'UNAUTHORIZED' : 'UPLOAD_FAILED')
    if (code === 'UPLOAD_EXPIRED' || code === 'UPLOAD_NOT_READY') uploaded.length = 0
    throw new ContractError(
      code,
      e.serverMessage ?? '계약서를 등록하지 못했어요. 다시 시도해 주세요.',
    )
  }
}

/** GET /contracts — 내 계약서 목록, 최신순 */
export async function listContracts(accessToken: string): Promise<ContractSummary[]> {
  let res: Envelope<ContractSummary[]>
  if (useMock) {
    await new Promise((r) => setTimeout(r, 500))
    res = { success: true, data: [...mockContracts], error: null }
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
