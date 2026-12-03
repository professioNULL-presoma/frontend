// 약관 조회가 기능별 목 설정을 따르는지 본다 (설정은 모듈을 불러올 때 읽으므로 매번 새로 불러온다)
const load = async (env: Record<string, string>) => {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('./consents')
}

describe('getConsentDocument mock flags', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('keeps the contract terms on mock while only auth uses the real server', async () => {
    const { getConsentDocument } = await load({
      VITE_USE_MOCK_API: 'false',
      VITE_USE_MOCK_CONTRACTS: 'true',
    })
    const doc = await getConsentDocument('CONTRACT_PROCESSING')
    expect(doc.documentType).toBe('CONTRACT_PROCESSING')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks the server for the signup terms when auth uses the real server', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { id: 'srv-1', documentType: 'SIGNUP_PRIVACY' },
          error: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    const { getConsentDocument } = await load({
      VITE_USE_MOCK_API: 'false',
      VITE_USE_MOCK_CONTRACTS: 'true',
    })
    const doc = await getConsentDocument('SIGNUP_PRIVACY')
    expect(doc.id).toBe('srv-1')
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/consent-documents/SIGNUP_PRIVACY')
  })
})
