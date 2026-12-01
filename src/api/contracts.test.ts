import {
  ContractError,
  MAX_TOTAL_BYTES,
  getContractStatus,
  listContracts,
  setMockContracts,
  uploadContract,
} from './contracts'

const file = (type: string, size = 10) => new File([new Uint8Array(size)], 'page', { type })

describe('uploadContract (mock)', () => {
  it('returns a PROCESSING contract', async () => {
    await expect(
      uploadContract([file('image/jpeg'), file('application/pdf')], 't'),
    ).resolves.toMatchObject({
      status: 'PROCESSING',
    })
  })

  it('rejects unsupported file types', async () => {
    await expect(uploadContract([file('text/plain')], 't')).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    })
  })

  it('rejects files over the size limit', async () => {
    const p = uploadContract([file('application/pdf', MAX_TOTAL_BYTES + 1)], 't')
    await expect(p).rejects.toBeInstanceOf(ContractError)
    await expect(p).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' })
  })
})

describe('listContracts (mock)', () => {
  it('lists a newly uploaded contract first, waiting for analysis', async () => {
    setMockContracts([])
    const { contractId } = await uploadContract([file('image/png')], 't')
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
    const up = uploadContract([file('image/jpeg')], 't')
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
