import { mockAnalysis } from '../data/analysisResult'
import { parseFindings } from './analysis'
import { ApiError, request } from './client'
import { ContractError, getContractStatus } from './contracts'

/**
 * 07 집주인에게 물어볼 질문 — 백엔드 #16·#17
 * GET    /v1/contracts/{id}/questions                AI·USER 질문 (AI 먼저, displayOrder 순)
 * POST   /v1/contracts/{id}/questions                { questionText } → 201 (같은 질문이 있으면 200으로 그 질문)
 * DELETE /v1/contracts/{id}/questions/{questionId}   직접 쓴 질문만 → 204
 */

export type QuestionSource = 'AI' | 'USER'

export type Question = {
  id: string
  source: QuestionSource
  /** AI 질문이 나온 결과 카드 (findings[].id). USER 질문은 null */
  findingId: string | null
  questionText: string
  /** AI 질문의 근거 원문 */
  evidence: string | null
  displayOrder: number
}

/** 직접 쓰는 질문 최대 길이 */
export const QUESTION_MAX_LENGTH = 200

type Envelope<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

const useMock = import.meta.env.VITE_USE_MOCK_CONTRACTS !== 'false'

// ── 목 응답: AI 질문은 예시 분석 결과에서, 직접 쓴 질문은 메모리에
const mockUserQuestions = new Map<string, Question[]>()
let mockSeq = 0

/** 테스트용: 직접 쓴 질문을 비운다 */
export function resetMockQuestions() {
  mockUserQuestions.clear()
}

async function mockList(contractId: string, accessToken: string): Promise<Question[]> {
  const contract = await getContractStatus(contractId, accessToken)
  const ai: Question[] =
    contract.processingStatus === 'COMPLETED'
      ? parseFindings(mockAnalysis.findings).flatMap((f, i) =>
          f.question
            ? [
                {
                  id: `ai-${contractId}-${f.id}`,
                  source: 'AI' as const,
                  findingId: f.id,
                  questionText: f.question,
                  evidence: f.evidence[0]?.text ?? null,
                  displayOrder: i + 1,
                },
              ]
            : [],
        )
      : []
  return [...ai, ...(mockUserQuestions.get(contractId) ?? [])]
}

async function call<T>(path: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  let res: Envelope<T> | undefined
  try {
    res = await request<Envelope<T> | undefined>(path, {
      ...init,
      headers: { Authorization: `Bearer ${accessToken}`, ...init.headers },
    })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ContractError('UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.')
    }
    if (e instanceof ApiError && e.code) {
      throw new ContractError(e.code, e.serverMessage ?? '요청을 처리하지 못했어요.')
    }
    throw e
  }
  if (res === undefined) return undefined as T
  if (!res.success) throw new ContractError(res.error.code, res.error.message)
  return res.data
}

const path = (contractId: string) => `/v1/contracts/${encodeURIComponent(contractId)}/questions`

/** 백엔드가 findingId 를 아직 안 주는 버전이어도 읽히게 */
const normalize = (q: Question): Question => ({
  ...q,
  findingId: q.findingId ?? null,
  evidence: q.evidence ?? null,
})

export async function listQuestions(contractId: string, accessToken: string): Promise<Question[]> {
  if (useMock) {
    await new Promise((r) => setTimeout(r, 300))
    return mockList(contractId, accessToken)
  }
  const list = await call<Question[]>(path(contractId), accessToken)
  return list.map(normalize)
}

export async function addQuestion(
  contractId: string,
  questionText: string,
  accessToken: string,
): Promise<Question> {
  const text = questionText.trim()
  if (!text) throw new ContractError('INVALID_INPUT', '질문 내용을 입력해 주세요.')
  if (useMock) {
    await getContractStatus(contractId, accessToken)
    const list = mockUserQuestions.get(contractId) ?? []
    const same = list.find((q) => q.questionText === text)
    if (same) return same
    const added: Question = {
      id: `user-${++mockSeq}`,
      source: 'USER',
      findingId: null,
      questionText: text,
      evidence: null,
      displayOrder: list.length + 1,
    }
    mockUserQuestions.set(contractId, [...list, added])
    return added
  }
  const added = await call<Question>(path(contractId), accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionText: text }),
  })
  return normalize(added)
}

export async function deleteQuestion(
  contractId: string,
  questionId: string,
  accessToken: string,
): Promise<void> {
  if (useMock) {
    const list = mockUserQuestions.get(contractId) ?? []
    if (!list.some((q) => q.id === questionId)) {
      throw new ContractError('QUESTION_NOT_FOUND', '질문을 찾을 수 없어요.')
    }
    mockUserQuestions.set(
      contractId,
      list.filter((q) => q.id !== questionId),
    )
    return
  }
  await call<void>(`${path(contractId)}/${encodeURIComponent(questionId)}`, accessToken, {
    method: 'DELETE',
  })
}
