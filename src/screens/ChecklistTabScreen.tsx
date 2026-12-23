import { useCallback, useEffect, useState } from 'react'
import {
  CheckError,
  listChecks,
  loadCheckInput,
  type CheckStatus,
  type CheckSummary,
} from '../api/checks'
import { Badge, type Tone } from '../components/Badge'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import { formatDate } from './HistoryScreen'
import './ChecklistTabScreen.css'

type Props = {
  accessToken: string
  onStart: () => void
  onOpen: (checkId: string) => void
  onNew: () => void
  onSelectTab: (tab: Tab) => void
  onUnauthorized: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: CheckSummary[]; page: number; hasNext: boolean; more: boolean }

const STATUS: Record<CheckStatus, { tone: Tone; label: string }> = {
  PROCESSING: { tone: 'progress', label: '확인 중' },
  COMPLETED: { tone: 'neutral', label: '확인 완료' },
  FAILED: { tone: 'warning', label: '확인 못 마침' },
}

/** 08-2 체크리스트 탭: 확인 시작 + 내 확인 내역 (docs/design-harness.md 5-5) */
export function ChecklistTabScreen({
  accessToken,
  onStart,
  onOpen,
  onNew,
  onSelectTab,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })

  const load = useCallback(
    async (signal?: { cancelled: boolean }) => {
      setState({ kind: 'loading' })
      try {
        const p = await listChecks(accessToken)
        if (!signal?.cancelled)
          setState({ kind: 'ready', items: p.items, page: p.page, hasNext: p.hasNext, more: false })
      } catch (e) {
        if (signal?.cancelled) return
        if (e instanceof CheckError && e.code === 'UNAUTHORIZED') return onUnauthorized()
        setState({ kind: 'error' })
      }
    },
    [accessToken, onUnauthorized],
  )

  useEffect(() => {
    const signal = { cancelled: false }
    // 화면에 들어올 때 내역을 불러온다 (외부 데이터 동기화)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(signal)
    return () => {
      signal.cancelled = true
    }
  }, [load])

  const loadMore = async () => {
    if (state.kind !== 'ready' || state.more) return
    setState({ ...state, more: true })
    try {
      const p = await listChecks(accessToken, state.page + 1)
      setState({
        kind: 'ready',
        items: [...state.items, ...p.items],
        page: p.page,
        hasNext: p.hasNext,
        more: false,
      })
    } catch (e) {
      if (e instanceof CheckError && e.code === 'UNAUTHORIZED') return onUnauthorized()
      setState({ ...state, more: false })
    }
  }

  return (
    <TabLayout
      active="checklist"
      onSelect={(tab) => (tab === 'checklist' ? void load() : onSelectTab(tab))}
      onNew={onNew}
    >
      <div className="cltab">
        <section className="cltab__start" aria-labelledby="cltab-start">
          <h2 id="cltab-start" className="t-h3">
            계약 전에
            <br />
            보증금 조건을 확인해요
          </h2>
          <p className="t-body-2 cltab__secondary">
            주소와 계약 조건을 넣으면 국토교통부·HUG 등 공공기관 기준을 통과하는지 보여 드려요.
            등기부를 올리면 더 자세히 확인해요.
          </p>
          <Button onClick={onStart}>확인 시작하기</Button>
        </section>

        <section className="cltab__history" aria-labelledby="cltab-history">
          <h3 id="cltab-history" className="t-title-2">
            내 확인 내역
          </h3>
          {state.kind === 'loading' && (
            <ul className="cltab__list" aria-busy="true" aria-label="내역 불러오는 중">
              {[0, 1].map((i) => (
                <li key={i} className="cltab__skeleton" />
              ))}
            </ul>
          )}
          {state.kind === 'error' && (
            <div className="cltab__empty" role="alert">
              <p className="t-title-2">내 확인 내역을 불러오지 못했어요</p>
              <Button variant="secondary" size="m" onClick={() => void load()}>
                다시 시도
              </Button>
            </div>
          )}
          {state.kind === 'ready' && state.items.length === 0 && (
            <p className="t-body-2 cltab__muted cltab__empty">아직 확인한 집이 없어요.</p>
          )}
          {state.kind === 'ready' && state.items.length > 0 && (
            <>
              <ul className="cltab__list" aria-labelledby="cltab-history">
                {state.items.map((c) => {
                  // 응답에 주소가 없어서 이 브라우저에서 입력한 값이 있을 때만 주소를 보여 준다
                  const address = loadCheckInput(c.checkId)?.address ?? '체크리스트 확인'
                  const s = STATUS[c.status]
                  return (
                    <li key={c.checkId}>
                      <button
                        type="button"
                        className="cltab__item"
                        onClick={() => onOpen(c.checkId)}
                      >
                        <span className="cltab__text">
                          <span className="t-title-2">{address}</span>
                          <span className="t-body-3 cltab__muted tabular">
                            {formatDate(c.createdAt)}
                          </span>
                        </span>
                        <Badge tone={s.tone}>{s.label}</Badge>
                        <Icon name="chevronRight" size={20} className="cltab__chevron" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {state.hasNext && (
                <Button
                  variant="secondary"
                  size="m"
                  disabled={state.more}
                  aria-busy={state.more}
                  onClick={() => void loadMore()}
                >
                  더 보기
                </Button>
              )}
            </>
          )}
        </section>
      </div>
    </TabLayout>
  )
}
