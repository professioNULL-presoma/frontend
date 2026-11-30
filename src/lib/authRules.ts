/**
 * 회원가입·로그인 입력 규칙. 백엔드 dev `auth/AuthService.java` 와 똑같이 맞춘다.
 * 백엔드 규칙이 바뀌면 여기도 같이 바꿔야 한다.
 */

/** Java `\s` 는 ASCII 공백만 뜻하므로 JS `\s` 대신 같은 문자만 적는다. */
const EMAIL_RE = /^[^ \t\n\v\f\r@]+@[^ \t\n\v\f\r@]+\.[^ \t\n\v\f\r@]+$/
const LETTER_RE = /[A-Za-z]/
const DIGIT_RE = /[0-9]/

export const EMAIL_MAX_LENGTH = 255
export const PASSWORD_MIN_LENGTH = 8
/** bcrypt 한계. 글자 수와 UTF-8 바이트 수 모두 이 값 이하여야 한다. */
export const PASSWORD_MAX_BYTES = 72
export const NICKNAME_MIN = 2
export const NICKNAME_MAX = 20

export const PASSWORD_HINT = '영문과 숫자를 섞어 8자 이상'

/** 백엔드처럼 앞뒤 공백을 지우고 소문자로 바꾼다. */
export const normalizeEmail = (v: string) => v.trim().toLowerCase()

/** 이모지처럼 두 칸을 쓰는 글자도 한 글자로 센다 (Java codePointCount 와 같음). */
export const countChars = (v: string) => Array.from(v).length

const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

export function emailError(raw: string): string | undefined {
  const email = normalizeEmail(raw)
  if (!email) return '이메일을 입력해 주세요'
  if (email.length > EMAIL_MAX_LENGTH) return `이메일은 ${EMAIL_MAX_LENGTH}자까지 입력할 수 있어요`
  if (!EMAIL_RE.test(email)) return '이메일 형식이 맞지 않아요'
  return undefined
}

export function signupPasswordError(password: string): string | undefined {
  if (!password) return '비밀번호를 입력해 주세요'
  if (password.length > PASSWORD_MAX_BYTES || utf8Bytes(password) > PASSWORD_MAX_BYTES)
    return '비밀번호가 너무 길어요'
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    !LETTER_RE.test(password) ||
    !DIGIT_RE.test(password)
  )
    return `${PASSWORD_HINT}으로 입력해 주세요`
  return undefined
}

export function nicknameError(raw: string): string | undefined {
  const n = countChars(raw.trim())
  if (n === 0) return '닉네임을 입력해 주세요'
  if (n < NICKNAME_MIN || n > NICKNAME_MAX)
    return `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요`
  return undefined
}
