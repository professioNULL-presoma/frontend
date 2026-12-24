import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { CheckItem } from '../api/checks'
import { CheckItemCard } from './CheckItemCard'

const renderItem = (item: CheckItem) =>
  render(
    <ul>
      <CheckItemCard item={item} />
    </ul>,
  )

describe('CheckItemCard', () => {
  it('미통과는 값과 기준을 같이 보여 준다', () => {
    renderItem({
      id: 'jeonse_ratio',
      status: 'checked',
      passed: false,
      value: 0.75,
      threshold: 0.7,
      evidence: '보증금 1억 원, 매매 시세 1억 3,300만 원',
      source: '국토교통부 실거래가',
      law_refs: [],
      precedents: [],
    })
    const card = screen.getByRole('listitem')
    expect(within(card).getByText('기준 미통과')).toBeInTheDocument()
    expect(within(card).getByText('75% / 기준 70%')).toBeInTheDocument()
    expect(within(card).getByText('국토교통부 실거래가')).toBeInTheDocument()
    // 법령·판례가 없으면 영역을 숨긴다
    expect(within(card).queryByRole('button', { name: /관련 법령/ })).not.toBeInTheDocument()
  })

  it.each(['missing', 'unreadable'] as const)('%s 는 통과로 보이지 않는다', (status) => {
    renderItem({ id: 'prior_mortgage', status, passed: null })
    const card = screen.getByRole('listitem')
    expect(within(card).getByText('확인 못 함')).toBeInTheDocument()
    expect(within(card).queryByText(/기준 통과/)).not.toBeInTheDocument()
    expect(
      within(card).getByText(
        status === 'missing' ? '등기부 확인에 필요한 자료가 없어요.' : '자료를 읽지 못했어요.',
      ),
    ).toBeInTheDocument()
  })

  it('checked 여도 passed 가 null 이면 통과로 보지 않는다', () => {
    renderItem({ id: 'illegal_building', status: 'checked', passed: null })
    expect(screen.getByText('확인 못 함')).toBeInTheDocument()
  })

  it.each([
    ['guarantee_insurance', 100_000_000, 120_000_000, '100,000,000원 / 한도 120,000,000원'],
    ['guarantee_insurance', 100_000_001, 0, '100,000,001원 / 한도 0원'],
    ['guarantee_insurance', 5_000_000, null, '5,000,000원'],
    ['prior_mortgage', 0, null, '0원'],
    ['recent_transfer', 0, 30, '0일 / 기준 30일'],
    ['jeonse_ratio', 0.70000001, 0.7, '70% 초과 / 기준 70%'],
    ['senior_debt_ratio', 1.25999999, 1.26, '126% 미만 / 기준 126%'],
    ['senior_debt_ratio', 1.26, 1.26, '126% / 기준 126%'],
    ['senior_debt_ratio', 1.3667, 1.26, '136.67% / 기준 126%'],
  ] as const)('%s의 값 %s와 기준 %s에 맞는 단위를 붙인다', (id, value, threshold, text) => {
    renderItem({ id, status: 'checked', passed: false, value, threshold })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByText('기준 미통과')).toBeInTheDocument()
  })

  it('보증보험 한도만 있고 보증금이 없으면 0원으로 채우지 않는다', () => {
    renderItem({
      id: 'guarantee_insurance',
      status: 'missing',
      passed: null,
      value: null,
      threshold: 120_000_000,
    })
    expect(screen.queryByText(/0원/)).not.toBeInTheDocument()
    expect(screen.getByText('확인 못 함')).toBeInTheDocument()
  })

  it('사용자 체크를 모름으로 두면 확인 방법을 알려 준다', () => {
    renderItem({ id: 'tax_arrears', status: 'missing', passed: null })
    expect(screen.getByText(/확인하지 않았어요. 집주인에게 납세증명서를/)).toBeInTheDocument()
  })

  it('관련 법령·판례를 펼치면 조문과 참고 판례 링크를 보여 준다', async () => {
    renderItem({
      id: 'recent_transfer',
      status: 'checked',
      passed: false,
      evidence: '갑구 3번 소유권 이전 2026-10-15 접수',
      source: '등기사항전부증명서',
      law_refs: [
        {
          law_name: '주택임대차보호법',
          article: '제3조',
          title: '대항력 등',
          text: '조문 본문',
          effective_date: '20261221',
          url: 'https://www.law.go.kr/법령/주택임대차보호법/제3조',
        },
      ],
      precedents: ['2017다48300'],
    })
    const toggle = screen.getByRole('button', { name: '관련 법령·판례 2' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('주택임대차보호법 제3조 (대항력 등)')).toBeInTheDocument()
    expect(screen.getByText('시행일 2026.12.21')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /국가법령정보센터에서 보기/ })).toHaveAttribute(
      'href',
      'https://www.law.go.kr/법령/주택임대차보호법/제3조',
    )
    expect(screen.getByText('참고')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /대법원 2017다48300 판례/ })).toHaveAttribute(
      'href',
      `https://www.law.go.kr/판례/(${encodeURIComponent('2017다48300')})`,
    )
  })
})
