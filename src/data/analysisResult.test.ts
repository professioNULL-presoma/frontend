import { formatManwon, formatWon, propertyTypeLabel } from './analysisResult'

describe('formatManwon', () => {
  it('formats 만원 amounts the toss.md way', () => {
    expect(formatManwon(50)).toBe('50만원')
    expect(formatManwon(1000)).toBe('1,000만원')
    expect(formatManwon(15000)).toBe('1억 5,000만원')
    expect(formatManwon(20000)).toBe('2억원')
  })
})

describe('formatWon', () => {
  it('formats 원 amounts from the API', () => {
    expect(formatWon(10_000_000)).toBe('1,000만원')
    expect(formatWon(450_000)).toBe('45만원')
    expect(formatWon(150_000_000)).toBe('1억 5,000만원')
    expect(formatWon(55_500)).toBe('55,500원')
    expect(formatWon(0)).toBe('0원')
  })
})

describe('propertyTypeLabel', () => {
  it('names known property types only', () => {
    expect(propertyTypeLabel('OFFICETEL')).toBe('오피스텔')
    expect(propertyTypeLabel('OTHER')).toBeNull()
    expect(propertyTypeLabel(null)).toBeNull()
  })
})
