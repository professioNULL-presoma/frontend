/** 백엔드 API 기본 경로. 개발은 Vite 프록시(/api), 배포는 VITE_API_BASE_URL 로 바꾼다. */
const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** 서버가 공통 오류 형식으로 보낸 코드 (예: INVALID_CREDENTIALS) */
    readonly code?: string,
    /** 서버가 보낸 사용자용 문구 */
    readonly serverMessage?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type ErrorFields = { code?: unknown; message?: unknown }
type ErrorResponse = ErrorFields & { error?: ErrorFields | null }

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ErrorResponse | null
    const error = body?.error ?? body
    const code = typeof error?.code === 'string' ? error.code : undefined
    const message = typeof error?.message === 'string' ? error.message : undefined
    throw new ApiError(
      res.status,
      `${init?.method ?? 'GET'} ${path} → ${res.status}`,
      code,
      message,
    )
  }
  // 204 No Content (예: DELETE) 는 본문이 없다
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}
