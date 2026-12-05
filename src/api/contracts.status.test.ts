// 실제 서버 모드의 단건 상태 조회. 목 설정은 모듈을 불러올 때 읽으므로 매번 새로 불러온다.
const loadServerMode = async () => {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK_CONTRACTS', 'false')
  return import('./contracts')
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('getContractStatus (server)', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('reads GET /v1/contracts/{id}', async () => {
    fetchMock.mockResolvedValue(
      json(200, {
        success: true,
        data: {
          contractId: 'c-1',
          analysisAttemptId: 'a-2',
          analysisStatus: 'RETAKE_REQUIRED',
          hasResult: false,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:01:00Z',
          analyzedAt: null,
          failure: null,
          retakePages: [2, 'x'],
        },
        error: null,
      }),
    )
    const { getContractStatus } = await loadServerMode()
    await expect(getContractStatus('c-1', 't')).resolves.toEqual({
      id: 'c-1',
      title: null,
      processingStatus: 'RETAKE_REQUIRED',
      createdAt: '2026-12-01T00:00:00Z',
      analysisAttemptId: 'a-2',
      hasResult: false,
      retakePages: [2],
      failure: null,
    })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/v1\/contracts\/c-1$/)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer t' })
  })

  it('falls back to the list on servers without the single-contract API', async () => {
    fetchMock
      .mockResolvedValueOnce(json(404, { status: 404, error: 'Not Found' }))
      .mockResolvedValueOnce(
        json(200, {
          success: true,
          data: [{ id: 'c-1', title: '가상', processingStatus: 'OCR_PROCESSING', createdAt: 'x' }],
          error: null,
        }),
      )
    const { getContractStatus } = await loadServerMode()
    await expect(getContractStatus('c-1', 't')).resolves.toMatchObject({
      processingStatus: 'OCR_PROCESSING',
    })
    expect(fetchMock.mock.calls[1]?.[0]).toMatch(/\/contracts$/)
  })

  it('falls back to the list when the server answers an unknown path with NOT_FOUND', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(404, {
          success: false,
          data: null,
          error: { code: 'NOT_FOUND', message: '요청한 경로를 찾을 수 없어요.' },
        }),
      )
      .mockResolvedValueOnce(
        json(200, {
          success: true,
          data: [{ id: 'c-1', title: '가상', processingStatus: 'REVIEWING', createdAt: 'x' }],
          error: null,
        }),
      )
    const { getContractStatus } = await loadServerMode()
    await expect(getContractStatus('c-1', 't')).resolves.toMatchObject({
      processingStatus: 'REVIEWING',
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('passes on CONTRACT_NOT_FOUND from the server', async () => {
    fetchMock.mockResolvedValue(
      json(404, {
        success: false,
        data: null,
        error: { code: 'CONTRACT_NOT_FOUND', message: '계약서를 찾을 수 없어요.' },
      }),
    )
    const { getContractStatus } = await loadServerMode()
    await expect(getContractStatus('c-1', 't')).rejects.toMatchObject({
      code: 'CONTRACT_NOT_FOUND',
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('reports an expired login', async () => {
    fetchMock.mockResolvedValue(json(401, {}))
    const { getContractStatus } = await loadServerMode()
    await expect(getContractStatus('c-1', 't')).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })
})

export {}
