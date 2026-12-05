import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { setMockContracts } from '../api/contracts'
import { resetMockQuestions } from '../api/questions'
import { QuestionsScreen, formatForCopy } from './QuestionsScreen'

const ID = 'c-done'

type HarnessProps = { initial?: string[]; onBack?: () => void; onUnauthorized?: () => void }

function Harness({ initial = [], onBack = vi.fn(), onUnauthorized = vi.fn() }: HarnessProps) {
  const [picked, setPicked] = useState(initial)
  return (
    <QuestionsScreen
      contractId={ID}
      accessToken="t"
      picked={picked}
      onPicksChange={setPicked}
      onBack={onBack}
      onUnauthorized={onUnauthorized}
    />
  )
}

const list = (name: string) => screen.getByRole('list', { name: new RegExp(name) })

beforeEach(() => {
  resetMockQuestions()
  setMockContracts([
    {
      id: ID,
      title: '부산 금정구 원룸',
      processingStatus: 'COMPLETED',
      createdAt: '2026-11-20T14:12:00+09:00',
    },
  ])
})

describe('QuestionsScreen', () => {
  it('numbers questions for copying', () => {
    expect(formatForCopy(['가', '나'])).toBe('1. 가\n2. 나')
  })

  it('shows picked AI questions first and the rest as suggestions', async () => {
    render(<Harness initial={['f1']} />)
    await screen.findByRole('heading', { name: /추천 질문/ })
    expect(within(list('물어볼 질문')).getAllByRole('listitem')).toHaveLength(1)
    expect(list('물어볼 질문')).toHaveTextContent('도배·장판')
    expect(within(list('추천 질문')).getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByRole('button', { name: '질문 1개 복사하기' })).toBeEnabled()
  })

  it('moves a suggestion up and back down', async () => {
    render(<Harness />)
    expect(
      await screen.findByText('아래 추천 질문에서 고르거나 직접 써 보세요.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '질문 복사하기' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /물어볼 질문에 추가: 소형 반려동물/ }))
    expect(list('물어볼 질문')).toHaveTextContent('소형 반려동물')
    await userEvent.click(
      screen.getByRole('button', { name: /물어볼 질문에서 빼기: 소형 반려동물/ }),
    )
    expect(list('추천 질문')).toHaveTextContent('소형 반려동물')
  })

  it('adds and deletes my own question', async () => {
    render(<Harness />)
    const input = await screen.findByLabelText('직접 쓸 질문')
    const add = screen.getByRole('button', { name: '추가' })
    expect(add).toBeDisabled()
    await userEvent.type(input, '  주차는 한 대까지 무료인가요?  ')
    await userEvent.click(add)
    expect(await screen.findByText('주차는 한 대까지 무료인가요?')).toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(list('물어볼 질문')).toHaveTextContent('내가 쓴 질문')
    await userEvent.click(screen.getByRole('button', { name: /내가 쓴 질문 삭제/ }))
    expect(screen.queryByText('주차는 한 대까지 무료인가요?')).not.toBeInTheDocument()
  })

  it('copies the questions to ask', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['f1', 'f2']} />)
    await user.click(await screen.findByRole('button', { name: '질문 2개 복사하기' }))
    expect(await navigator.clipboard.readText()).toMatch(/^1\. 살면서.*\n2\. 중도 퇴실/)
    expect(screen.getByText('복사했어요. 문자나 메신저에 붙여 넣으세요.')).toBeInTheDocument()
  })

  it('has no suggestions before the analysis is done', async () => {
    setMockContracts([
      {
        id: ID,
        title: null,
        processingStatus: 'REVIEWING',
        createdAt: '2026-11-20T14:12:00+09:00',
      },
    ])
    render(<Harness />)
    expect(await screen.findByText('추천 질문이 없어요.')).toBeInTheDocument()
  })

  it('offers a way back when the contract is missing', async () => {
    setMockContracts([])
    const onBack = vi.fn()
    render(<Harness onBack={onBack} />)
    expect(await screen.findByText('계약서를 찾을 수 없어요.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '결과로 돌아가기' }))
    expect(onBack).toHaveBeenCalled()
  })
})
