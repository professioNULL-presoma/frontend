import { useState, type FormEvent } from 'react'
import { AuthError, signup, type LoginData } from '../api/auth'
import { ApiError } from '../api/client'
import { BottomCTA } from '../components/BottomCTA'
import { Checkbox } from '../components/Checkbox'
import { Icon } from '../components/Icon'
import { TermsSheet } from '../components/TermsSheet'
import { TextField } from '../components/TextField'
import { TopBar } from '../components/TopBar'
import {
  PASSWORD_HINT,
  emailError,
  nicknameError,
  normalizeEmail,
  signupPasswordError,
} from '../lib/authRules'
import './SignupScreen.css'

type Props = {
  onBack: () => void
  onSignedUp: (data: LoginData) => void
}

type Field = 'email' | 'password' | 'confirm' | 'nickname' | 'consent' | 'form'
type Errors = Partial<Record<Field, string>>

type Values = { email: string; password: string; confirm: string; nickname: string }
type InputKey = keyof Values

/** 칸 하나의 검사 결과. 규칙은 백엔드와 같은 lib/authRules 를 쓴다. */
function fieldError(key: InputKey, v: Values): string | undefined {
  switch (key) {
    case 'email':
      return emailError(v.email)
    case 'password':
      return signupPasswordError(v.password)
    case 'confirm':
      if (!v.confirm) return '비밀번호를 한 번 더 입력해 주세요'
      return v.confirm !== v.password ? '비밀번호가 서로 달라요' : undefined
    case 'nickname':
      return nicknameError(v.nickname)
  }
}

const INPUT_KEYS: InputKey[] = ['email', 'password', 'confirm', 'nickname']

export function validateSignup(v: Values & { consent: boolean }): Errors {
  const e: Errors = {}
  for (const key of INPUT_KEYS) {
    const msg = fieldError(key, v)
    if (msg) e[key] = msg
  }
  if (!v.consent) e.consent = '필수 동의에 체크해 주세요'
  return e
}

export function SignupScreen({ onBack, onSignedUp }: Props) {
  const [values, setValues] = useState<Values>({
    email: '',
    password: '',
    confirm: '',
    nickname: '',
  })
  // 약관 시트에서 "확인"을 누른 바로 그 문서의 id. 가입 요청에 이 값을 그대로 보낸다.
  // (가입 직전에 다시 조회하면, 그 사이 새 버전이 올라왔을 때 읽은 약관과 보내는 id가 달라진다)
  const [agreedDocId, setAgreedDocId] = useState<string | null>(null)
  const consent = agreedDocId !== null
  const [errors, setErrors] = useState<Errors>({})
  const [termsOpen, setTermsOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // 네 칸이 모두 채워져야 버튼이 켜진다. 동의는 누르면 안내한다.
  const filled = INPUT_KEYS.every((k) => values[k].trim() !== '')

  const set = (key: InputKey) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = { ...values, [key]: e.target.value }
    setValues(next)
    // 빨간 줄이 떠 있는 칸은 고치는 대로 다시 검사한다.
    // 비밀번호를 바꾸면 확인 칸도 다시 맞춰 본다.
    setErrors((v) => ({
      ...v,
      [key]: v[key] && fieldError(key, next),
      ...(key === 'password' && v.confirm ? { confirm: fieldError('confirm', next) } : {}),
      form: undefined,
    }))
  }

  /** 입력한 뒤 칸을 벗어나면 그 칸을 검사한다. 빈 칸은 넘어간다. */
  const check = (key: InputKey) => () => {
    if (values[key].trim()) setErrors((v) => ({ ...v, [key]: fieldError(key, values) }))
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    const found = validateSignup({ ...values, consent })
    setErrors(found)
    if (Object.keys(found).length > 0 || !agreedDocId) return

    setSubmitting(true)
    try {
      const data = await signup({
        email: normalizeEmail(values.email),
        password: values.password,
        nickname: values.nickname.trim(),
        agreedConsentDocumentIds: [agreedDocId],
      })
      onSignedUp(data)
    } catch (err) {
      if (err instanceof AuthError && err.code === 'EMAIL_ALREADY_EXISTS') {
        setErrors({ email: err.message })
      } else if (err instanceof AuthError && err.code === 'INVALID_CONSENT') {
        // 확인한 뒤 약관이 새 버전으로 바뀐 경우: 체크를 풀고 다시 읽게 한다
        setAgreedDocId(null)
        setErrors({ consent: '약관이 새로 바뀌었어요. 내용을 다시 확인하고 동의해 주세요' })
      } else {
        setErrors({
          form:
            err instanceof AuthError
              ? err.message
              : err instanceof ApiError && err.serverMessage
                ? err.serverMessage
                : '지금은 가입할 수 없어요. 잠시 후 다시 시도해 주세요.',
        })
      }
      setSubmitting(false)
    }
  }

  return (
    <form className="signup" onSubmit={onSubmit} noValidate>
      <TopBar title="회원가입" onBack={onBack} />
      <div className="signup__body">
        <h2 className="t-h3">
          이메일로
          <br />
          가입해 주세요
        </h2>

        <div className="signup__fields">
          <TextField
            label="이메일"
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="example@email.com"
            value={values.email}
            error={errors.email}
            onChange={set('email')}
            onBlur={check('email')}
          />
          <TextField
            label="비밀번호"
            type="password"
            name="new-password"
            autoComplete="new-password"
            value={values.password}
            error={errors.password}
            hint={PASSWORD_HINT}
            onChange={set('password')}
            onBlur={check('password')}
          />
          <TextField
            label="비밀번호 확인"
            type="password"
            name="confirm-password"
            autoComplete="new-password"
            value={values.confirm}
            error={errors.confirm}
            onChange={set('confirm')}
            onBlur={check('confirm')}
          />
          <TextField
            label="닉네임"
            name="nickname"
            autoComplete="nickname"
            placeholder="2~20자"
            value={values.nickname}
            error={errors.nickname}
            onChange={set('nickname')}
            onBlur={check('nickname')}
          />
        </div>

        <div className={`signup__consent${errors.consent ? ' signup__consent--error' : ''}`}>
          <label className="signup__consent-label">
            <Checkbox
              checked={consent}
              aria-haspopup="dialog"
              aria-describedby={errors.consent ? 'signup-consent-error' : undefined}
              onChange={(e) => {
                // 체크는 약관을 열어 "확인"을 눌러야 되고, 해제는 바로 된다
                if (e.target.checked) setTermsOpen(true)
                else setAgreedDocId(null)
              }}
            />
            <span className="t-body-2">개인정보 수집·이용 동의 (필수)</span>
          </label>
          <button
            type="button"
            className="signup__terms"
            aria-label="개인정보 수집·이용 동의 내용 보기"
            onClick={() => setTermsOpen(true)}
          >
            <Icon name="chevronRight" size={20} strokeWidth={2} />
          </button>
        </div>
        {errors.consent && (
          <p id="signup-consent-error" className="t-body-3 signup__error">
            {errors.consent}
          </p>
        )}

        {errors.form && (
          <p className="signup__form-error t-body-2" role="alert">
            <Icon name="warn" size={18} strokeWidth={2} />
            {errors.form}
          </p>
        )}
      </div>

      <BottomCTA type="submit" busy={submitting} disabled={submitting || !filled}>
        {submitting ? '가입하는 중…' : '가입하기'}
      </BottomCTA>

      <TermsSheet
        type={termsOpen ? 'SIGNUP_PRIVACY' : null}
        onClose={() => setTermsOpen(false)}
        agreeLabel="확인"
        onAgree={(doc) => {
          setAgreedDocId(doc.id)
          setErrors((v) => ({ ...v, consent: undefined }))
          setTermsOpen(false)
        }}
      />
    </form>
  )
}
