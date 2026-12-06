import { mockAnalysis } from '../data/analysisResult'
import { getAnalysis, parseFindings } from './analysis'
import { setMockContracts } from './contracts'

describe('parseFindings', () => {
  it('reads the AI findings format (snake_case)', () => {
    const [f] = parseFindings(mockAnalysis.findings)
    expect(f).toEqual({
      id: 'f1',
      category: 'MUST_KNOW',
      riskLevel: 'CAUTION',
      topic: 'RESTORATION',
      title: '퇴실할 때 도배·장판 비용을 내가 내요',
      explanation: expect.any(String),
      actions: [expect.any(String)],
      evidence: [
        {
          page: 2,
          clauseLabel: '특약 3항',
          text: '임차인은 퇴실 시 도배 및 장판 교체 비용 일체를 부담한다.',
        },
      ],
      question: expect.any(String),
    })
  })

  it('also reads camelCase keys', () => {
    const [f] = parseFindings([
      {
        title: '제목',
        category: 'DISCUSS',
        riskLevel: 'CAUTION',
        evidence: [{ clauseLabel: '특약 1항', text: '원문' }],
      },
    ])
    expect(f).toMatchObject({
      id: 'f1',
      riskLevel: 'CAUTION',
      evidence: [{ page: null, clauseLabel: '특약 1항', text: '원문' }],
    })
  })

  it('drops items without a title and tolerates unknown codes', () => {
    const list = parseFindings([
      null,
      { id: 'x' },
      { id: 'y', title: '새 항목', category: 'NEW', risk_level: 'HIGH', evidence: [{}] },
    ])
    expect(list).toEqual([
      {
        id: 'y',
        category: 'DISCUSS',
        riskLevel: 'CHECK',
        topic: 'OTHER',
        title: '새 항목',
        explanation: '',
        actions: [],
        evidence: [],
        question: null,
      },
    ])
    expect(parseFindings(undefined)).toEqual([])
  })
})

describe('getAnalysis (mock)', () => {
  const contract = (id: string, processingStatus: 'COMPLETED' | 'REVIEWING') => ({
    id,
    title: '부산 남구 투룸',
    processingStatus,
    createdAt: '2026-12-01T00:00:00Z',
  })

  it('returns the result of a completed contract', async () => {
    setMockContracts([contract('a', 'COMPLETED')])
    const res = await getAnalysis('a', 't')
    expect(res).toMatchObject({ contractId: 'a', title: '부산 남구 투룸' })
    expect(res.findings).toHaveLength(mockAnalysis.findings.length)
  })

  it('throws ANALYSIS_NOT_READY while the analysis is running', async () => {
    setMockContracts([contract('a', 'REVIEWING')])
    await expect(getAnalysis('a', 't')).rejects.toMatchObject({ code: 'ANALYSIS_NOT_READY' })
  })

  it('throws CONTRACT_NOT_FOUND for an unknown id', async () => {
    setMockContracts([])
    await expect(getAnalysis('nope', 't')).rejects.toMatchObject({ code: 'CONTRACT_NOT_FOUND' })
  })
})
