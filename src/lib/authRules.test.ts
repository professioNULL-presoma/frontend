import { emailError, nicknameError, normalizeEmail, signupPasswordError } from './authRules'

// 백엔드 dev auth/AuthService.java 와 같은 결과가 나와야 한다
describe('authRules', () => {
  it('normalizes and checks email like the backend', () => {
    expect(normalizeEmail('  Demo@Jipsa.KR ')).toBe('demo@jipsa.kr')
    expect(emailError('')).toBe('이메일을 입력해 주세요')
    expect(emailError('a@b')).toBe('이메일 형식이 맞지 않아요')
    expect(emailError('a b@c.d')).toBe('이메일 형식이 맞지 않아요')
    expect(emailError(' A@B.CD ')).toBeUndefined()
    expect(emailError(`${'a'.repeat(250)}@b.cd`)).toBeUndefined() // 255자
    expect(emailError(`${'a'.repeat(251)}@b.cd`)).toBe('이메일은 255자까지 입력할 수 있어요')
  })

  it('needs 8+ chars with a letter and a digit, up to 72 UTF-8 bytes', () => {
    expect(signupPasswordError('abcd123')).toMatch(/8자 이상/)
    expect(signupPasswordError('abcdefgh')).toMatch(/8자 이상/)
    expect(signupPasswordError('12345678')).toMatch(/8자 이상/)
    expect(signupPasswordError('abcd1234')).toBeUndefined()
    expect(signupPasswordError('a1' + 'x'.repeat(70))).toBeUndefined() // 72바이트
    expect(signupPasswordError('a1' + 'x'.repeat(71))).toBe('비밀번호가 너무 길어요')
    // 한글은 한 글자에 3바이트: 24글자 = 74바이트
    expect(signupPasswordError('a1' + '가'.repeat(24))).toBe('비밀번호가 너무 길어요')
  })

  it('counts nickname by characters after trimming (emoji = 1)', () => {
    expect(nicknameError('  ')).toBe('닉네임을 입력해 주세요')
    expect(nicknameError(' 가 ')).toMatch(/2~20자/)
    expect(nicknameError('🏠'.repeat(20))).toBeUndefined()
    expect(nicknameError('가'.repeat(21))).toMatch(/2~20자/)
  })
})
