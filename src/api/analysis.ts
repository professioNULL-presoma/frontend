import { mockAnalysis } from '../data/analysisResult'
import { ApiError, request } from './client'
import { ContractError, getContractStatus, type ProcessingStatus } from './contracts'

/**
 * GET /contracts/{id}/analysis — harness docs/api.md, docs/findings.md(v0.3) 기준.
 * findings는 백엔드가 AI 응답(snake_case)을 그대로 저장해서 돌려준다.
 */

/** 화면 구역 */
export type FindingCategory = 'MUST_KNOW' | 'DISCUSS' | 'MISSING'
export type RiskLevel = 'CAUTION' | 'CHECK' | 'GOOD'

export type Evidence = {
  /** 1부터. 올린 순서대로 이어 붙인 페이지 번호 */
  page: number | null
  /** "제1조", "특약 3항". 못 정하면 null */
  clauseLabel: string | null
  /** 계약서 원문 (마스킹된 상태) */
  text: string
}

export type Finding = {
  id: string
  category: FindingCategory
  riskLevel: RiskLevel
  topic: string
  title: string
  explanation: string
  actions: string[]
  evidence: Evidence[]
  /** 집주인에게 물어볼 질문. GOOD은 null */
  question: string | null
}

/** 금액은 원 단위. 계약서에서 못 찾은 값은 null */
export type ContractConditions = {
  propertyType: string | null
  propertyAddressMasked: string | null
  depositAmount: number | null
  monthlyRentAmount: number | null
  maintenanceFeeAmount: number | null
}

export type Analysis = {
  contractId: string
  title: string | null
  processingStatus: ProcessingStatus
  reviewId: string
  summary: string | null
  findings: Finding[]
  /** ISO 8601. 공개된 결과의 완료 시각 */
  completedAt: string | null
  conditions: ContractConditions
}

type Envelope<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

const useMock = import.meta.env.VITE_USE_MOCK_CONTRACTS !== 'false'

const CATEGORIES: FindingCategory[] = ['MUST_KNOW', 'DISCUSS', 'MISSING']
const RISK_LEVELS: RiskLevel[] = ['CAUTION', 'CHECK', 'GOOD']

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
/** snake_case 우선, 백엔드가 camelCase로 바꿔도 읽히게 */
const field = (o: Obj, snake: string, camel = snake) => o[snake] ?? o[camel]
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

function toEvidence(v: unknown): Evidence | null {
  if (!isObj(v)) return null
  const text = str(v.text)
  if (!text) return null
  const page = field(v, 'page')
  return {
    page: typeof page === 'number' ? page : null,
    clauseLabel: str(field(v, 'clause_label', 'clauseLabel')),
    text,
  }
}

/**
 * findings 배열을 화면에서 쓸 모양으로 바꾼다.
 * 형식이 아직 확정 전이라, 제목이 없는 항목만 버리고 모르는 코드 값은 가장 가까운 값으로 본다.
 */
export function parseFindings(raw: unknown): Finding[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((v, i): Finding[] => {
    if (!isObj(v)) return []
    const title = str(v.title)
    if (!title) return []
    const category = field(v, 'category') as FindingCategory
    const risk = field(v, 'risk_level', 'riskLevel') as RiskLevel
    const actions = field(v, 'actions')
    const evidence = field(v, 'evidence')
    return [
      {
        id: str(v.id) ?? `f${i + 1}`,
        category: CATEGORIES.includes(category) ? category : 'DISCUSS',
        riskLevel: RISK_LEVELS.includes(risk) ? risk : 'CHECK',
        topic: str(v.topic) ?? 'OTHER',
        title,
        explanation: str(v.explanation) ?? '',
        actions: Array.isArray(actions) ? actions.filter((a): a is string => !!str(a)) : [],
        evidence: Array.isArray(evidence)
          ? evidence.map(toEvidence).filter((e): e is Evidence => e !== null)
          : [],
        question: str(v.question),
      },
    ]
  })
}

type RawAnalysis = Omit<Analysis, 'findings'> & { findings: unknown }

async function mockGetAnalysis(contractId: string, accessToken: string): Promise<RawAnalysis> {
  // 목 저장소의 상태를 따른다: 없으면 404, 아직 분석 중이면 409
  const contract = await getContractStatus(contractId, accessToken)
  if (contract.processingStatus !== 'COMPLETED') {
    throw new ContractError('ANALYSIS_NOT_READY', '공개된 분석 결과가 아직 없어요.')
  }
  return { ...mockAnalysis, contractId, title: contract.title ?? mockAnalysis.title }
}

/** GET /contracts/{id}/analysis — 공개된 분석 결과 */
export async function getAnalysis(contractId: string, accessToken: string): Promise<Analysis> {
  let data: RawAnalysis
  if (useMock) {
    data = await mockGetAnalysis(contractId, accessToken)
  } else {
    let res: Envelope<RawAnalysis>
    try {
      res = await request<Envelope<RawAnalysis>>(
        `/contracts/${encodeURIComponent(contractId)}/analysis`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      )
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        throw new ContractError('UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.')
      }
      // 404 CONTRACT_NOT_FOUND, 409 ANALYSIS_NOT_READY 는 화면이 코드로 나눠서 처리한다
      if (e instanceof ApiError && e.code) {
        throw new ContractError(e.code, e.serverMessage ?? '결과를 불러오지 못했어요.')
      }
      throw e
    }
    if (!res.success) throw new ContractError(res.error.code, res.error.message)
    data = res.data
  }
  return { ...data, findings: parseFindings(data.findings) }
}
