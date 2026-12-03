import { ApiError, request } from './client'
import { getHealth } from './health'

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
