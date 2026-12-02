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
          data: { items: [{ id: 'srv-1', documentType: 'SIGNUP_PRIVACY' }] },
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
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/v1/consent-documents?scope=signup')
    expect(fetchMock.mock.calls[0]?.[1].headers).not.toHaveProperty('Authorization')
  })

  it('requires login before requesting contract terms without a session', async () => {
    const { getConsentDocument } = await load({ VITE_USE_MOCK_CONTRACTS: 'false' })
    const { clearSession } = await import('./session')
    clearSession()
    await expect(getConsentDocument('CONTRACT_PROCESSING')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the session token and picks the processing terms from the contract list', async () => {
    const { getConsentDocument } = await load({ VITE_USE_MOCK_CONTRACTS: 'false' })
    const { saveSession, clearSession } = await import('./session')
    saveSession({ accessToken: 'test-token', user: { nickname: '테스트' } })
    try {
      fetchMock.mockResolvedValue(
        Response.json({
          success: true,
          data: {
            items: [
              { id: 'other', documentType: 'RESEARCH_USE' },
              { id: 'processing', documentType: 'CONTRACT_PROCESSING' },
            ],
          },
          error: null,
        }),
      )
      expect((await getConsentDocument('CONTRACT_PROCESSING')).id).toBe('processing')
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/consent-documents?scope=contract',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
        }),
      )
    } finally {
      clearSession()
    }
  })
})
