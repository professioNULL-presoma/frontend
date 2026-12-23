import { describe, expect, it } from 'vitest'
import { isFullDate, monthDay, parseWon, readWon } from './money'

describe('parseWon', () => {
  it('빈칸은 null, 0은 0으로 구분한다', () => {
    expect(parseWon('')).toBeNull()
    expect(parseWon('  ')).toBeNull()
    expect(parseWon('0')).toBe(0)
    expect(parseWon('100,000,000')).toBe(100_000_000)
  })
})

describe('readWon', () => {
  it('억·만 단위로 읽는다', () => {
    expect(readWon(100_000_000)).toBe('1억원')
    expect(readWon(122_000_000)).toBe('1억 2,200만원')
    expect(readWon(85_000_000)).toBe('8,500만원')
    expect(readWon(500_000)).toBe('50만원')
    expect(readWon(3_000)).toBe('3,000원')
    expect(readWon(0)).toBe('0원')
  })
})

describe('isFullDate', () => {
  it('연·월·일이 모두 있고 실제로 있는 날짜만 받는다', () => {
    expect(isFullDate('2026-12-20')).toBe(true)
    expect(isFullDate('2026-12')).toBe(false)
    expect(isFullDate('2026-02-30')).toBe(false)
    expect(isFullDate('')).toBe(false)
  })
})

it('monthDay', () => {
  expect(monthDay('2026-12-18')).toBe('12월 18일')
})
