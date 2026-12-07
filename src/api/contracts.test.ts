import {
  ContractError,
  MAX_FILE_BYTES,
  getContractStatus,
  listContracts,
  prepareContractUpload,
  setMockContracts,
  uploadContract,
  type MaskContractFiles,
} from './contracts'

const file = (type: string, size = 10) => new File([new Uint8Array(size)], 'page', { type })
const consentDocumentId = 'consent-version-1'
const maskFixture: MaskContractFiles = async (files) =>
  files.map((original) => new File(['masked fixture'], 'masked-page', { type: original.type }))
const upload = async (...files: File[]) =>
  uploadContract(await prepareContractUpload(files, consentDocumentId, maskFixture), 't')

describe('uploadContract (mock)', () => {
  it('returns the ID of the newly uploaded contract', async () => {
    await expect(upload(file('application/pdf'))).resolves.toMatchObject({
      contractId: expect.any(String),
    })
  })

  it('rejects unsupported file types', async () => {
    await expect(upload(file('text/plain'))).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    })
  })

  it('rejects files over the size limit', async () => {
    const p = upload(file('application/pdf', MAX_FILE_BYTES + 1))
    await expect(p).rejects.toBeInstanceOf(ContractError)
    await expect(p).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' })
  })

  it('rejects mixing PDF and photos', async () => {
    await expect(upload(file('application/pdf'), file('image/jpeg'))).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    })
  })
})

describe('listContracts (mock)', () => {
  it('lists a newly uploaded contract first, waiting for analysis', async () => {
    setMockContracts([])
    const { contractId } = await upload(file('image/png'))
    const list = await listContracts('t')
    expect(list[0]).toMatchObject({ id: contractId, processingStatus: 'UPLOADED', title: null })
  })
})

describe('getContractStatus (mock)', () => {
  afterEach(() => vi.useRealTimers())

  it('finds the contract in GET /contracts', async () => {
    setMockContracts([
      { id: 'a', title: null, processingStatus: 'REVIEWING', createdAt: '2026-12-01T00:00:00Z' },
    ])
    await expect(getContractStatus('a', 't')).resolves.toMatchObject({
      processingStatus: 'REVIEWING',
    })
  })

  it('throws CONTRACT_NOT_FOUND for an unknown id', async () => {
    setMockContracts([])
    await expect(getContractStatus('nope', 't')).rejects.toMatchObject({
      code: 'CONTRACT_NOT_FOUND',
    })
  })

  it('moves a freshly uploaded mock contract through the steps', async () => {
    vi.useFakeTimers()
    setMockContracts([])
    const draft = await prepareContractUpload([file('image/jpeg')], consentDocumentId, maskFixture)
    const up = uploadContract(draft, 't')
    await vi.advanceTimersByTimeAsync(800)
    const { contractId } = await up
    const statusAfter = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms)
      const p = getContractStatus(contractId, 't')
      await vi.advanceTimersByTimeAsync(500)
      return (await p).processingStatus
    }
    expect(await statusAfter(0)).toBe('UPLOADED')
    expect(await statusAfter(1000)).toBe('OCR_PROCESSING')
    expect(await statusAfter(10_000)).toBe('COMPLETED')
  })
})

describe('uploadContract (API)', () => {
  const signedFields = (id: string) => ({ key: id, policy: 'signed-policy' })

  const grant = (id: string) =>
    Response.json(
      {
        uploadId: id,
        uploadUrl: `https://s3.example/${id}?signature=test`,
        objectUrl: `https://s3.example/${id}`,
        fields: signedFields(id),
      },
      { status: 201 },
    )

  const expectS3Post = (call: Parameters<typeof fetch> | undefined, id: string, file: File) => {
    const [url, options] = call ?? []
    expect(url).toBe(`https://s3.example/${id}?signature=test`)
    expect(options).toEqual({
      method: 'POST',
      body: expect.any(FormData),
      credentials: 'omit',
    })
    expect(Array.from((options?.body as FormData).entries())).toEqual([
      ...Object.entries(signedFields(id)),
      ['file', file],
    ])
  }

  const loadApi = async (mode = 'production') => {
    vi.resetModules()
    vi.stubEnv('VITE_USE_MOCK_CONTRACTS', 'false')
    vi.stubEnv('MODE', mode)
    return import('./contracts')
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('makes no requests when masking is unavailable, fails, is partial, or returns an original', async () => {
    const originals = [file('image/jpeg'), file('image/png')]
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const api = await loadApi()
    const submit = async (mask?: MaskContractFiles) =>
      api.uploadContract(await api.prepareContractUpload(originals, consentDocumentId, mask), 't')

    await expect(submit()).rejects.toMatchObject({ code: 'MASKING_UNAVAILABLE' })
    await expect(
      submit(vi.fn().mockRejectedValue(new Error('second page failed'))),
    ).rejects.toMatchObject({ code: 'MASKING_FAILED' })
    await expect(submit(async () => [file('image/jpeg')])).rejects.toMatchObject({
      code: 'MASKING_FAILED',
    })
    await expect(submit(async () => originals)).rejects.toMatchObject({ code: 'MASKING_FAILED' })
    const unprepared = { filesToUpload: originals, consentDocumentId, uploaded: [] }
    // @ts-expect-error 업로드에는 prepareContractUpload가 반환한 결과가 필요하다.
    const unpreparedRequest = api.uploadContract(unprepared, 't')
    await expect(unpreparedRequest).rejects.toMatchObject({ code: 'MASKING_REQUIRED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the selected synthetic file in upload demo mode', async () => {
    const selected = new File(['synthetic demo'], 'demo.pdf', { type: 'application/pdf' })
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(grant('demo'))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ contractId: 'demo-contract' }, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const api = await loadApi('upload-demo')

    const draft = await api.prepareContractUpload([selected], consentDocumentId)
    await expect(api.uploadContract(draft, 't')).resolves.toEqual({ contractId: 'demo-contract' })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/uploads',
      expect.objectContaining({
        body: JSON.stringify({
          displayName: selected.name,
          fileType: selected.type,
          fileSizeBytes: selected.size,
          consentDocumentId,
          agreed: true,
          checksumSha256: 'ATwP0FUSS/O6zVV83ihaIa3kKK9e8QalvO443PDu6rg=',
        }),
      }),
    )
    expectS3Post(fetchMock.mock.calls[1], 'demo', selected)
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/v1/contracts',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('signs and sends only masked files and retries the unfinished file in order', async () => {
    const originals = [file('image/jpeg'), file('image/png')]
    const first = new File(['first masked page'], 'masked-first.png', { type: 'image/png' })
    const second = new File(['second masked page'], 'masked-second.png', { type: 'image/png' })
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(grant('one'))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(grant('failed'))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(grant('two'))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ contractId: 'contract' }, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const api = await loadApi()
    const draft = await api.prepareContractUpload(originals, consentDocumentId, async () => [
      first,
      second,
    ])

    await expect(api.uploadContract(draft, 't')).rejects.toMatchObject({ code: 'UPLOAD_FAILED' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    await expect(api.uploadContract(draft, 't')).resolves.toEqual({ contractId: 'contract' })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/uploads',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer t' }),
        body: JSON.stringify({
          displayName: first.name,
          fileType: first.type,
          fileSizeBytes: first.size,
          consentDocumentId,
          agreed: true,
          checksumSha256: 'xZ5uyXdCBdbggiuTxlgqLTiV0TkdEOY/ufYPcewMNdk=',
        }),
      }),
    )
    expectS3Post(fetchMock.mock.calls[1], 'one', first)
    expectS3Post(fetchMock.mock.calls[5], 'two', second)
    expect(fetchMock).toHaveBeenNthCalledWith(
      7,
      '/api/v1/contracts',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          title: '원룸 계약서',
          files: [
            { uploadId: 'one', objectUrl: 'https://s3.example/one', uploadOrder: 1 },
            { uploadId: 'two', objectUrl: 'https://s3.example/two', uploadOrder: 2 },
          ],
          consentDocumentIds: [consentDocumentId],
        }),
      }),
    )
  })

  it('keeps the registration payload for retries and discards expired grants', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(grant('one'))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockRejectedValueOnce(new TypeError('connection lost'))
      .mockResolvedValueOnce(
        Response.json({ code: 'UPLOAD_EXPIRED', message: '만료', details: [] }, { status: 409 }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const api = await loadApi()
    const draft = await api.prepareContractUpload(
      [file('application/pdf')],
      consentDocumentId,
      maskFixture,
    )

    await expect(api.uploadContract(draft, 't')).rejects.toThrow('connection lost')
    await expect(api.uploadContract(draft, 't')).rejects.toMatchObject({
      code: 'UPLOAD_EXPIRED',
      message: '만료',
    })
    expect(fetchMock.mock.calls[3]).toEqual(fetchMock.mock.calls[2])
    expect(draft.uploaded).toEqual([])
  })
})
