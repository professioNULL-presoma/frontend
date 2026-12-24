import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckInput } from './checks'
import { resolveCheckMode, mockResult } from './checks'

const input: CheckInput = {
  address: '부산광역시 가상구 테스트로 101 0301호',
  deposit: 100_000_000,
  monthlyRent: 0,
  otherDeposits: null,
  contractDate: '2026-12-20',
  userChecks: {
    contract_party: true,
    deposit_account: true,
    tax_arrears: true,
    landlord_hug_list: false,
  },
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  sessionStorage.clear()
  localStorage.clear()
})

async function load(mock?: boolean) {
  vi.resetModules()
  for (const name of ['VITE_USE_MOCK_API', 'VITE_USE_MOCK_CONTRACTS', 'VITE_USE_MOCK_CHECKS']) {
    vi.stubEnv(name, mock === undefined ? undefined : String(mock))
  }
  const api = await import('./checks')
  const session = await import('./session')
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  session.saveSession({ accessToken: 'test', user: { nickname: '가상' } })
  return { api, session, fetcher }
}

const grant = (id = 'copy-1') =>
  Response.json({
    success: true,
    data: {
      uploadId: id,
      uploadUrl: 'https://fixture.invalid/upload',
      fields: { key: 'test-copy' },
    },
  })
const success = (status = 'PROCESSING') =>
  Response.json({ checkId: 'detail', status }, { status: 202 })
const file = () => {
  const copy = new File(['synthetic'], 'masked.pdf', { type: 'application/pdf' })
  Object.defineProperty(copy, 'arrayBuffer', {
    value: async () => new ArrayBuffer(9),
    configurable: true,
  })
  return copy
}

describe('체크리스트 연결 설정', () => {
  it.each([
    [true, undefined, undefined, undefined, 'disabled'],
    [true, 'true', undefined, undefined, 'mock'],
    [false, 'true', 'true', 'true', 'disabled'],
    [true, 'false', 'false', 'true', 'disabled'],
    [true, 'true', 'false', 'true', 'disabled'],
    [true, 'false', 'false', 'false', 'live'],
    [false, 'false', 'false', 'false', 'live'],
  ] as const)('개발 %s, 확인 %s, 인증 %s, 동의 %s', (DEV, checks, auth, consent, expected) => {
    expect(
      resolveCheckMode({
        DEV,
        VITE_USE_MOCK_CHECKS: checks,
        VITE_USE_MOCK_API: auth,
        VITE_USE_MOCK_CONTRACTS: consent,
      }),
    ).toBe(expected)
  })
  it('기본 설정에서 가상 판정, 업로드, 제출, 목록과 상세 요청을 모두 막는다', async () => {
    const { api, fetcher } = await load()
    for (const call of [
      () => api.createCheck(input, 't'),
      () => api.getCheck('a', 't'),
      () => api.listChecks('t'),
      () => api.uploadRegistry(file(), 'doc', 't'),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('모의 확인도 HUG 이력이 있으면 확인 필요이고 임의의 판례나 조문을 노출하지 않는다', () => {
    const result = mockResult(input, true)
    expect(result.grade).toBe('확인 필요')
    expect(result.items.find((i) => i.id === 'landlord_hug_list')?.passed).toBe(false)
    expect(result.items.every((i) => !i.precedents?.length && !i.law_refs?.length)).toBe(true)
  })
})
describe('등기부 접수', () => {
  it('응답을 잃으면 이미 올린 사본으로만 다시 접수한다. FAILED가 확인된 다음에는 다시 올린다', async () => {
    const { api, fetcher } = await load(false)
    const copy = file()
    fetcher
      .mockResolvedValueOnce(grant())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(success('FAILED'))
      .mockResolvedValueOnce(grant('copy-2'))
      .mockResolvedValueOnce(new Response())
      .mockResolvedValueOnce(success())
    const send = () => api.submitRegistryCheck(input, copy, 'doc', 'test')
    await expect(send()).rejects.toMatchObject({ code: 'RECEIPT_UNKNOWN' })
    await expect(send()).resolves.toMatchObject({ status: 'FAILED' })
    await send()
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/uploads?purpose=registry',
      'https://fixture.invalid/upload',
      '/api/v1/checks',
      '/api/v1/checks',
      '/api/v1/uploads?purpose=registry',
      'https://fixture.invalid/upload',
      '/api/v1/checks',
    ])
    const calls = fetcher.mock.calls
    expect(calls[1]![1].credentials).toBe('omit')
    expect(calls[1]![1].headers).toBeUndefined()
    expect(calls[2]![1].body).toBe(calls[3]![1].body)
    expect(JSON.parse(calls[2]![1].body)).toEqual({ ...input, uploadId: 'copy-1' })
    expect(JSON.parse(calls[6]![1].body).uploadId).toBe('copy-2')
  })
  it.each(['file', 'consent', 'input', 'account'])(
    '%s 변경 뒤에는 기존 업로드를 재사용하지 않는다',
    async (change) => {
      const { api, fetcher, session } = await load(false)
      const copy = file()
      fetcher
        .mockResolvedValueOnce(grant())
        .mockResolvedValueOnce(new Response())
        .mockResolvedValueOnce(Response.json({}, { status: 503 }))
        .mockResolvedValueOnce(grant('copy-2'))
        .mockResolvedValueOnce(new Response())
        .mockResolvedValueOnce(success())
      await expect(api.submitRegistryCheck(input, copy, 'doc', 'test')).rejects.toMatchObject({
        status: 503,
      })
      if (change === 'account')
        session.saveSession({ accessToken: 'second', user: { nickname: '가상' } })
      await api.submitRegistryCheck(
        change === 'input' ? { ...input, otherDeposits: 0 } : input,
        change === 'file' ? file() : copy,
        change === 'consent' ? 'other' : 'doc',
        change === 'account' ? 'second' : 'test',
      )
      expect(JSON.parse(fetcher.mock.calls[5]![1].body).uploadId).toBe('copy-2')
    },
  )
  it('동의가 없으면 권한을 발급받지 않고 저장소 전송이 실패하면 확인을 요청하지 않는다', async () => {
    const { api, fetcher } = await load(false)
    await expect(api.submitRegistryCheck(input, file(), '', 'test')).rejects.toMatchObject({
      code: 'CONSENT_REQUIRED',
    })
    expect(fetcher).not.toHaveBeenCalled()
    fetcher
      .mockResolvedValueOnce(grant())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
    await expect(api.submitRegistryCheck(input, file(), 'doc', 'test')).rejects.toMatchObject({
      code: 'UPLOAD_FAILED',
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it.each([0, 1, 2])('로그아웃이 %i번째 단계에 발생하면 다음 요청을 막는다', async (stage) => {
    const { api, fetcher, session } = await load(false)
    const copy = file()
    const stop = (step: number) => {
      if (stage === step) session.clearSession()
    }
    Object.defineProperty(copy, 'arrayBuffer', {
      value: async () => {
        stop(0)
        return new ArrayBuffer(9)
      },
    })
    fetcher
      .mockImplementationOnce(async () => {
        stop(1)
        return grant()
      })
      .mockImplementationOnce(async () => {
        stop(2)
        return new Response()
      })
    await expect(api.submitRegistryCheck(input, copy, 'doc', 'test')).rejects.toMatchObject({
      code: 'SESSION_CHANGED',
    })
    expect(fetcher).toHaveBeenCalledTimes(stage)
  })
  it.each([400, 401, 404, 409, 413, 415, 422, 503])(
    'HTTP %i를 판정으로 바꾸지 않는다',
    async (status) => {
      const { api, fetcher } = await load(false)
      fetcher.mockResolvedValueOnce(
        Response.json({ success: false, error: { code: 'TEST' } }, { status }),
      )
      await expect(api.createCheck(input, 'test')).rejects.toMatchObject({ status })
    },
  )
})
describe('로그인별 내역', () => {
  it('로그아웃하면 임시 입력과 진행 중인 모의 결과가 다른 계정에 보이지 않는다', async () => {
    const { api, session, fetcher } = await load(true)
    vi.useFakeTimers()
    api.saveCheckInput('a', input, true)
    expect(api.isDetailedCheck('a')).toBe(true)
    const pending = api.createCheck(input, 'test')
    session.clearSession()
    expect(sessionStorage.getItem('jipsa.checkInputs')).toBeNull()
    session.saveSession({ accessToken: 'test', user: { nickname: '가상' } })
    await vi.advanceTimersByTimeAsync(301)
    const { checkId } = await pending
    const list = api.listChecks('test')
    const detail = expect(api.getCheck(checkId, 'test')).rejects.toMatchObject({ status: 404 })
    await vi.advanceTimersByTimeAsync(301)
    await detail
    expect((await list).items).toEqual([])
    expect(api.loadCheckInput('a')).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('같은 세션에서 토큰만 갱신하면 유지하고 다음 로그인에서는 지운다', async () => {
    const { api, session } = await load(false)
    const login = { accessToken: 'a', sessionId: 'one', user: { nickname: '가상' } }
    session.saveSession(login)
    api.saveCheckInput('a', input)
    session.updateAccessToken('one', 'refreshed')
    expect(api.loadCheckInput('a')).toEqual(input)
    session.saveSession({ ...login, sessionId: 'two' })
    expect(api.loadCheckInput('a')).toBeNull()
  })
})
