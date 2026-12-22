import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, refreshSession, request } from './client'
import { getHealth } from './health'
import { clearSession, loadSession, saveSession } from './session'

afterEach(() => vi.unstubAllGlobals())

describe('request', () => {
  it('calls health through /api', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"status":"ok"}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getHealth()).resolves.toEqual({ status: 'ok' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/health')
  })

  it('throws ApiError on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })))
    await expect(getHealth()).rejects.toBeInstanceOf(ApiError)
  })

  it('reads code and message from the error envelope', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          {
            success: false,
            data: null,
            error: { code: 'INVALID_CREDENTIALS', message: '이메일 또는 비밀번호가 맞지 않아요.' },
          },
          { status: 401 },
        ),
      ),
    )
    const p = request('/auth/login', { method: 'POST' })
    await expect(p).rejects.toBeInstanceOf(ApiError)
    await expect(p).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      serverMessage: '이메일 또는 비밀번호가 맞지 않아요.',
    })
  })

  it('still throws ApiError when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Bad Gateway', { status: 502 })),
    )
    await expect(request('/health')).rejects.toMatchObject({ status: 502, code: undefined })
  })

  it('calls the backend path under /api', async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: {}, error: null }))
    vi.stubGlobal('fetch', fetchMock)
    await request('/auth/me')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything())
  })
})

const sessionId = 'session-1'
const auth = { headers: { Authorization: 'Bearer old' } }

describe('authenticated request refresh', () => {
  beforeEach(() => {
    saveSession({ accessToken: 'old', sessionId, user: { nickname: '미니' } })
  })

  afterEach(() => {
    clearSession(sessionId)
  })

  it('shares a refresh and retries concurrent expired requests with the new token', async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/v1/sessions/refresh')) {
        expect(init.credentials).toBe('include')
        expect(JSON.parse(init.body as string)).toEqual({ sessionId })
        return Response.json({ data: { accessToken: 'new' } })
      }
      return new Headers(init.headers).get('Authorization') === 'Bearer new'
        ? Response.json({ ok: true })
        : Response.json({ error: { code: 'TOKEN_EXPIRED' } }, { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(Promise.all([request('/first', auth), request('/second', auth)])).resolves.toEqual(
      [{ ok: true }, { ok: true }],
    )
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(1)
    expect(loadSession()?.accessToken).toBe('new')
    await expect(request('/third', auth)).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('does not replay the original request when the refresh session is invalid', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      Response.json(
        { error: { code: url.endsWith('/refresh') ? 'INVALID_TOKEN' : 'TOKEN_EXPIRED' } },
        { status: 401 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(request('/private', auth)).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('restores a session when browser storage only has the login metadata', async () => {
    sessionStorage.clear()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ data: { accessToken: 'new' } })),
    )

    await expect(refreshSession(sessionId)).resolves.toEqual('new')
    expect(loadSession()).toEqual({ sessionId, accessToken: 'new', nickname: '미니' })
  })
})
