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

type ErrorEnvelope = { success: false; error?: { code?: unknown; message?: unknown } | null }

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    // 백엔드는 4xx 에도 { success:false, data:null, error:{ code, message } } 를 보낸다
    const body = (await res.json().catch(() => null)) as ErrorEnvelope | null
    const code = typeof body?.error?.code === 'string' ? body.error.code : undefined
    const message = typeof body?.error?.message === 'string' ? body.error.message : undefined
    throw new ApiError(
      res.status,
      `${init?.method ?? 'GET'} ${path} → ${res.status}`,
      code,
      message,
    )
  }
  return (await res.json()) as T
}
