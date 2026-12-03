/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  /** 'false' 로 두면 로그인·회원가입이 실제 API를 부른다. 기본은 목 응답. */
  readonly VITE_USE_MOCK_API?: string
  /** 'false' 로 두면 계약서 목록·업로드가 실제 API를 부른다. 기본은 목 응답. */
  readonly VITE_USE_MOCK_CONTRACTS?: string
}
