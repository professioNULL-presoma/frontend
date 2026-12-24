import { describe, expect, it } from 'vitest'
import { isFullDate, monthDay, parseWon, readWon } from './money'

describe('parseWon', () => {
  it('빈칸은 null, 0은 0으로 구분한다', () => {
    expect(parseWon('')).toBeNull()
    expect(parseWon('  ')).toBeNull()
    expect(parseWon('0')).toBe(0)
    expect(parseWon('100,000,000')).toBe(100_000_000)
    expect(parseWon(' 1,000 ')).toBe(1000)
    expect(parseWon('9,007,199,254,740,991')).toBe(Number.MAX_SAFE_INTEGER)
  })

  it.each([
    '-1200',
    '+50',
    '1.5',
    '1e5',
    '1억 2천만원',
    '1 000',
    '1,00',
    '1,2,345',
    '10,',
    ',203',
    '012,345',
    '1,,000',
    '9,007,199,254,740,992',
    '9007199254740993',
    '1'.repeat(320),
  ])('잘못된 금액이나 정확히 표현할 수 없는 금액을 거른다 (%s)', (text) => {
    expect(parseWon(text)).toBeNull()
  })
})

describe('readWon', () => {
  it('억·만 단위로 읽는다', () => {
    expect(readWon(100_000_000)).toBe('1억원')
    expect(readWon(122_000_000)).toBe('1억 2,200만원')
    expect(readWon(85_000_000)).toBe('8,500만원')
    expect(readWon(500_000)).toBe('50만원')
    expect(readWon(3_000)).toBe('3,000원')
    expect(readWon(100_000_001)).toBe('1억 1원')
    expect(readWon(122_009_999)).toBe('1억 2,200만 9,999원')
    expect(readWon(10_001)).toBe('1만 1원')
    expect(readWon(0)).toBe('0원')
  })
})

describe('isFullDate', () => {
  it('연·월·일이 모두 있고 실제로 있는 날짜만 받는다', () => {
    expect(isFullDate('2026-12-20')).toBe(true)
    expect(isFullDate('2026-12')).toBe(false)
    expect(isFullDate('2026-02-30')).toBe(false)
    expect(isFullDate('2024-02-29')).toBe(true)
    expect(isFullDate('2026-02-29')).toBe(false)
    expect(isFullDate('0000-01-01')).toBe(false)
    expect(isFullDate('2026-2-1')).toBe(false)
    expect(isFullDate('')).toBe(false)
  })
})

it('monthDay', () => {
  expect(monthDay('2026-12-18')).toBe('12월 18일')
})
