import { ApiError, request } from './client'

/** consent_documents.document_type (backend dev) */
export type ConsentDocumentType =
  'SIGNUP_PRIVACY' | 'CONTRACT_PROCESSING' | 'EXPERT_SHARING' | 'RESEARCH_USE'

export type ConsentDocument = {
  id: string
  documentType: ConsentDocumentType
  version: string
  title: string
  content: string
  isRequired: boolean
  /** ISO 8601 */
  effectiveAt: string
}

type Envelope<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

type ConsentType = 'SIGNUP_PRIVACY' | 'CONTRACT_PROCESSING'

/**
 * 약관은 그 약관을 쓰는 기능의 목 설정을 따른다.
 * 가입 약관은 인증(VITE_USE_MOCK_API), 계약서 처리 약관은 계약서 기능(VITE_USE_MOCK_CONTRACTS).
 * (인증만 실서버에 붙여도 업로드 화면의 약관은 목으로 열린다)
 */
const isMockFor = (type: ConsentType) =>
  (type === 'SIGNUP_PRIVACY'
    ? import.meta.env.VITE_USE_MOCK_API
    : import.meta.env.VITE_USE_MOCK_CONTRACTS) !== 'false'

// ⚠️ 목 응답용 자리표시 문구. 실제 약관이 아니며 법무 검토를 거친 문서로 교체해야 한다.
const PLACEHOLDER_NOTICE = '※ 화면 확인용 예시 문구예요. 실제 약관은 서비스 공개 전에 교체돼요.\n\n'
const mockDocuments: Record<'SIGNUP_PRIVACY' | 'CONTRACT_PROCESSING', ConsentDocument> = {
  SIGNUP_PRIVACY: {
    id: '00000000-0000-4000-8000-0000000000a1',
    documentType: 'SIGNUP_PRIVACY',
    version: 'v0.1',
    title: '개인정보 수집·이용 동의',
    isRequired: true,
    effectiveAt: '2026-12-09T00:00:00+09:00',
    content:
      PLACEHOLDER_NOTICE +
      '1. 수집 항목\n이메일, 비밀번호(암호화 저장), 닉네임\n\n' +
      '2. 이용 목적\n회원 식별, 로그인, 분석 내역 제공\n\n' +
      '3. 보관 기간\n회원 탈퇴 시까지. 탈퇴하면 지체 없이 삭제해요.\n\n' +
      '4. 동의를 거부할 권리\n동의하지 않을 수 있어요. 다만 동의하지 않으면 가입할 수 없어요.',
  },
  CONTRACT_PROCESSING: {
    id: '00000000-0000-4000-8000-0000000000a2',
    documentType: 'CONTRACT_PROCESSING',
    version: 'v0.1',
    title: '계약서 이미지 처리 동의',
    isRequired: true,
    effectiveAt: '2026-12-09T00:00:00+09:00',
    content:
      PLACEHOLDER_NOTICE +
      '1. 처리 항목\n계약서 사진·PDF, 사진에서 읽어낸 글자\n\n' +
      '2. 이용 목적\n계약 조건 분석과 결과 제공\n\n' +
      '3. 전송 전 확인\n이 기기에서 만든 사본을 전송해요. 자동으로 가리지 못한 정보는 사본과 분석 결과에 남을 수 있으니 모든 쪽을 직접 확인해 주세요.\n\n' +
      '4. 동의를 거부할 권리\n동의하지 않을 수 있어요. 다만 동의하지 않으면 계약서를 분석할 수 없어요.',
  },
}

/** 목 응답에서 지금 시행 중인 문서 id. 목 회원가입이 백엔드처럼 이 id만 받는다. */
export const currentMockConsentId = (type: 'SIGNUP_PRIVACY' | 'CONTRACT_PROCESSING') =>
  mockDocuments[type].id

/** 테스트용: 목 응답의 문서를 새 버전으로 바꾼다 */
export function setMockConsentDocument(doc: ConsentDocument) {
  if (doc.documentType === 'SIGNUP_PRIVACY' || doc.documentType === 'CONTRACT_PROCESSING')
    mockDocuments[doc.documentType] = doc
}

/** 현재 시행 중인 문서 중 화면에서 요청한 유형을 고른다. */
export async function getConsentDocument(
  type: ConsentType,
  accessToken?: string,
): Promise<ConsentDocument> {
  if (isMockFor(type)) {
    await new Promise((r) => setTimeout(r, 300))
    return mockDocuments[type]
  }
  const scope = type === 'SIGNUP_PRIVACY' ? 'signup' : 'contract'
  const token = scope === 'contract' ? accessToken : undefined
  if (scope === 'contract' && !token) throw new ApiError(401, '로그인이 필요해요.')
  const res = await request<Envelope<{ items: ConsentDocument[] }>>(
    `/v1/consent-documents?scope=${scope}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  )
  if (!res.success) throw new Error(res.error.message)
  const document = res.data.items.find((item) => item.documentType === type)
  if (!document) throw new Error('현재 시행 중인 동의 문서가 없어요.')
  return document
}
