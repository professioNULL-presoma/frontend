import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

// navigator.locks 처럼 같은 이름 잠금을 하나씩만 내준다 (재진입 불가)
function exclusiveLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    request<T>(_name: string, run: () => Promise<T>): Promise<T> {
      const next = tail.then(run)
      tail = next.catch(() => undefined)
      return next
    },
  }
}

it('refreshes an expired token during withdrawal without waiting on its own session lock', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK_API', 'false')
  vi.stubGlobal('navigator', { ...navigator, locks: exclusiveLocks() })
  const { withdraw } = await import('./auth')
  const { clearSession, saveSession } = await import('./session')
  saveSession({ accessToken: 'old', sessionId: 'session-1', user: { nickname: '미니' } })

  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/v1/sessions/refresh')) return Response.json({ data: { accessToken: 'new' } })
    expect(init.method).toBe('DELETE')
    expect(JSON.parse(init.body as string)).toEqual({ password: 'pass1234' })
    return new Headers(init.headers).get('Authorization') === 'Bearer new'
      ? new Response(null, { status: 204 })
      : Response.json({ error: { code: 'TOKEN_EXPIRED' } }, { status: 401 })
  })
  vi.stubGlobal('fetch', fetchMock)

  await expect(withdraw('old', 'pass1234')).resolves.toBeUndefined()
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/users/me',
    '/api/v1/sessions/refresh',
    '/api/v1/users/me',
  ])
  clearSession('session-1')
})
