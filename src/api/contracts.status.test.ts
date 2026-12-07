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

describe('retakeContract (server)', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  const statusBody = (analysisAttemptId: string | null) =>
    json(200, {
      success: true,
      data: {
        contractId: 'c-1',
        analysisAttemptId,
        analysisStatus: 'RETAKE_REQUIRED',
        hasResult: false,
        createdAt: 'x',
        failure: null,
        retakePages: [1],
      },
      error: null,
    })
  const file = new File(['masked'], 'm.pdf', { type: 'application/pdf' })
  const prepare = (mod: Awaited<ReturnType<typeof loadServerMode>>) =>
    mod.prepareContractUpload([file], 'consent-1', async () => [
      new File(['masked'], 'm.pdf', { type: 'application/pdf' }),
    ])

  it('sends the new files with the latest attempt id to the same contract', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock
      .mockResolvedValueOnce(statusBody('attempt-1'))
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(
        json(202, {
          contractId: 'c-1',
          analysisAttemptId: 'attempt-2',
          analysisStatus: 'UPLOADED',
          hasResult: false,
        }),
      )
    await expect(mod.retakeContract('c-1', upload, 't')).resolves.toMatchObject({
      contractId: 'c-1',
    })
    const [url, init] = fetchMock.mock.calls[3] as [string, RequestInit]
    expect(url).toMatch(/\/v1\/contracts\/c-1\/analyses$/)
    expect(JSON.parse(init.body as string)).toEqual({
      previousAttemptId: 'attempt-1',
      files: [{ uploadId: 'u-1', objectUrl: 'o-1', uploadOrder: 1 }],
      consentDocumentIds: ['consent-1'],
    })
  })

  it('resends the same attempt, files and consent when the response was lost', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock
      .mockResolvedValueOnce(statusBody('attempt-1'))
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      // 서버는 접수했지만 202 응답이 사라짐
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json(202, { contractId: 'c-1' }))
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toThrow('Failed to fetch')
    await expect(mod.retakeContract('c-1', upload, 't')).resolves.toMatchObject({
      contractId: 'c-1',
    })
    // 다시 보낼 때는 상태를 다시 묻거나 파일을 다시 올리지 않는다
    expect(fetchMock).toHaveBeenCalledTimes(5)
    const bodies = [3, 4].map((i) => (fetchMock.mock.calls[i] as [string, RequestInit])[1].body)
    expect(bodies[1]).toBe(bodies[0])
    expect(JSON.parse(bodies[1] as string)).toMatchObject({ previousAttemptId: 'attempt-1' })
    expect(upload.retakeRequest).toBeNull()
  })

  it('resends the same request after a gateway error (502·504)', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock
      .mockResolvedValueOnce(statusBody('attempt-1'))
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(json(504, {}))
      .mockResolvedValueOnce(json(202, { contractId: 'c-1' }))
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toBeTruthy()
    expect(upload.retakeRequest).toEqual({ contractId: 'c-1', previousAttemptId: 'attempt-1' })
    await expect(mod.retakeContract('c-1', upload, 't')).resolves.toMatchObject({
      contractId: 'c-1',
    })
    expect(fetchMock).toHaveBeenCalledTimes(5)
    const bodies = [3, 4].map((i) => (fetchMock.mock.calls[i] as [string, RequestInit])[1].body)
    expect(bodies[1]).toBe(bodies[0])
  })

  it('forgets the request when the server answered with a 4xx', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock
      .mockResolvedValueOnce(statusBody('attempt-1'))
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(
        json(400, { success: false, data: null, error: { code: 'INVALID_REQUEST', message: 'x' } }),
      )
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    })
    expect(upload.retakeRequest).toBeNull()
  })

  it('does not upload files when the contract can no longer be retaken', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock.mockResolvedValueOnce(
      json(200, {
        success: true,
        data: {
          contractId: 'c-1',
          analysisAttemptId: 'attempt-2',
          analysisStatus: 'OCR_PROCESSING',
          hasResult: false,
          createdAt: 'x',
          failure: null,
          retakePages: [],
        },
        error: null,
      }),
    )
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toMatchObject({
      code: 'RETAKE_NOT_ALLOWED',
    })
    // 권한 발급·S3 업로드 없이 상태 조회 한 번만
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('does not create a new contract when the attempt id is missing', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock.mockResolvedValueOnce(statusBody(null))
    await expect(mod.retakeContract('c-1', upload, 't', { allowNew: true })).rejects.toMatchObject({
      code: 'ANALYSIS_ATTEMPT_UNKNOWN',
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('uploads as a new contract only after the screen warned about it', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    const noSingleApi = () =>
      fetchMock.mockResolvedValueOnce(json(404, {})).mockResolvedValueOnce(
        json(200, {
          success: true,
          data: [{ id: 'c-1', title: null, processingStatus: 'FAILED', createdAt: 'x' }],
          error: null,
        }),
      )
    noSingleApi()
    await expect(mod.checkRetake('c-1', 't')).resolves.toBe('new')
    noSingleApi()
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toMatchObject({
      code: 'RETAKE_AS_NEW',
    })
    noSingleApi()
    fetchMock
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(json(201, { contractId: 'c-new' }))
    await expect(mod.retakeContract('c-1', upload, 't', { allowNew: true })).resolves.toEqual({
      contractId: 'c-new',
    })
    expect(fetchMock.mock.lastCall?.[0]).toMatch(/\/v1\/contracts$/)
  })

  it('checks that a retake goes into the same contract', async () => {
    const mod = await loadServerMode()
    fetchMock.mockResolvedValueOnce(statusBody('attempt-1'))
    await expect(mod.checkRetake('c-1', 't')).resolves.toBe('same')
  })

  it('passes on 409 conflicts', async () => {
    const mod = await loadServerMode()
    const upload = await prepare(mod)
    fetchMock
      .mockResolvedValueOnce(statusBody('attempt-1'))
      .mockResolvedValueOnce(
        json(200, {
          uploadId: 'u-1',
          uploadUrl: 'https://s3/post',
          objectUrl: 'o-1',
          fields: { key: 'k' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(
        json(409, {
          success: false,
          data: null,
          error: { code: 'ANALYSIS_ATTEMPT_CHANGED', message: '다른 요청이 먼저 접수됐어요.' },
        }),
      )
    await expect(mod.retakeContract('c-1', upload, 't')).rejects.toMatchObject({
      code: 'ANALYSIS_ATTEMPT_CHANGED',
    })
  })
})

export {}
