import { useCallback, useEffect, useState } from 'react'
import { ContractError, listContracts, type ContractSummary } from '../api/contracts'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { StatusBadge, statusView } from '../components/StatusBadge'
import type { Tab } from '../components/TabBar'
import { TabLayout } from '../components/TabLayout'
import './HistoryScreen.css'

type Props = {
  accessToken: string
  nickname?: string
  registeredId?: string
  onOpen: (contract: ContractSummary) => void
  /** 분석 중·다시 찍기 계약서 → 05 진행 화면 */
  onTrack: (contract: ContractSummary) => void
  /** 분석 실패 계약서 → 같은 계약서에 다시 올리기 */
  onRetry: (contract: ContractSummary) => void
  onNew: () => void
  /** 하단 탭: 다른 탭으로 (홈 탭은 목록 새로고침) */
  onSelectTab: (tab: Tab) => void
  onUnauthorized: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; contracts: ContractSummary[] }

/** 분석이 아직 진행 중인 계약서가 있으면 이 간격으로 목록을 다시 불러온다 */
export const REFRESH_INTERVAL_MS = 5000
const inProgress = (c: ContractSummary) =>
  statusView(c.processingStatus).action === 'track' && c.processingStatus !== 'RETAKE_REQUIRED'

const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' })
/** ISO → "2026.11.20" */
export const formatDate = (iso: string) => dateFmt.format(new Date(iso)).replaceAll('-', '.')

export function HistoryScreen({
  accessToken,
  nickname,
  registeredId,
  onOpen,
  onTrack,
  onRetry,
  onNew,
  onSelectTab,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(
    async (signal?: { cancelled: boolean }) => {
      setState({ kind: 'loading' })
      try {
        const contracts = await listContracts(accessToken)
        if (!signal?.cancelled) setState({ kind: 'ready', contracts })
      } catch (e) {
        if (signal?.cancelled) return
        if (e instanceof ContractError && e.code === 'UNAUTHORIZED') return onUnauthorized()
        setState({ kind: 'error', message: '내역을 불러오지 못했어요.' })
      }
    },
    [accessToken, onUnauthorized],
  )

  /** 목록을 그대로 둔 채 다시 불러온다. 실패하면 지금 목록을 계속 보여 준다. */
  const refresh = useCallback(
    async (signal?: { cancelled: boolean }) => {
      setRefreshing(true)
      try {
        const contracts = await listContracts(accessToken)
        if (!signal?.cancelled) setState({ kind: 'ready', contracts })
      } catch (e) {
        if (!signal?.cancelled && e instanceof ContractError && e.code === 'UNAUTHORIZED')
          onUnauthorized()
      } finally {
        if (!signal?.cancelled) setRefreshing(false)
      }
    },
    [accessToken, onUnauthorized],
  )

  useEffect(() => {
    const signal = { cancelled: false }
    // 화면에 들어올 때 목록을 불러온다 (외부 데이터 동기화)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(signal)
    return () => {
      signal.cancelled = true
    }
  }, [load])

  // 분석 중인 계약서가 있으면 상태가 바뀌는지 주기적으로 다시 불러온다
  const waiting = state.kind === 'ready' && state.contracts.some(inProgress)
  useEffect(() => {
    if (!waiting) return
    const signal = { cancelled: false }
    const timer = setInterval(() => void refresh(signal), REFRESH_INTERVAL_MS)
    return () => {
      signal.cancelled = true
      clearInterval(timer)
    }
  }, [waiting, refresh])

  return (
    <TabLayout
      active="home"
      onSelect={(tab) => (tab === 'home' ? void refresh() : onSelectTab(tab))}
      onNew={onNew}
    >
      <div className="history">
        <div className="history__head">
          <h2 className="t-h3">
            {nickname ? `${nickname}님이 ` : ''}확인한
            <br />
            계약서예요
          </h2>
          {state.kind === 'ready' &&
            state.contracts.some((contract) => contract.id === registeredId) && (
              <p className="t-body-2" role="status">
                계약서가 등록됐어요.
              </p>
            )}
          <div className="history__list-head">
            <div className="history__list-title">
              <h3 id="history-list-title" className="t-title-2">
                내 계약서
              </h3>
              {state.kind === 'ready' && state.contracts.length > 0 && (
                <span className="t-label-m history__muted tabular">{state.contracts.length}건</span>
              )}
            </div>
            <button
              type="button"
              className="history__refresh t-label-m"
              onClick={() => void refresh()}
              disabled={state.kind !== 'ready' || refreshing}
              aria-busy={refreshing}
            >
              <Icon
                name="refresh"
                size={16}
                strokeWidth={2}
                className={refreshing ? 'history__spin' : undefined}
              />
              새로고침
            </button>
          </div>
        </div>

        <div className="history__scroll">
          {state.kind === 'loading' && (
            <ul className="history__list" aria-busy="true" aria-label="내역 불러오는 중">
              {[0, 1, 2].map((i) => (
                <li key={i} className="history__skeleton" />
              ))}
            </ul>
          )}

          {state.kind === 'error' && (
            <div className="history__empty" role="alert">
              <p className="t-title-2">{state.message}</p>
              <p className="t-body-3 history__muted">잠시 후 다시 시도해 주세요.</p>
              <Button variant="secondary" size="m" onClick={() => void load()}>
                다시 시도
              </Button>
            </div>
          )}

          {state.kind === 'ready' && state.contracts.length === 0 && (
            <div className="history__empty">
              <span className="history__empty-icon">
                <Icon name="file" size={28} />
              </span>
              <p className="t-title-2">아직 분석한 계약서가 없어요</p>
              <p className="t-body-3 history__muted">계약서를 찍어 올리면 여기에 모아둘게요.</p>
              <Button size="m" onClick={onNew}>
                계약서 분석하기
              </Button>
            </div>
          )}

          {state.kind === 'ready' && state.contracts.length > 0 && (
            <ul className="history__list" aria-labelledby="history-list-title">
              {state.contracts.map((c) => {
                const v = statusView(c.processingStatus)
                const title = c.title ?? '제목 없는 계약서'
                const content = (
                  <>
                    <span className="history__icon">
                      <Icon name="file" size={22} />
                    </span>
                    <span className="history__text">
                      <span className="t-title-2">{title}</span>
                      <span className="t-body-3 history__muted tabular">
                        {formatDate(c.createdAt)} · {v.sub}
                      </span>
                    </span>
                    <StatusBadge status={c.processingStatus} />
                  </>
                )
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="history__row"
                      onClick={() =>
                        v.action === 'open'
                          ? onOpen(c)
                          : v.action === 'track'
                            ? onTrack(c)
                            : onRetry(c)
                      }
                    >
                      {content}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <p className="t-body-3 history__muted history__disclaimer">
            집사의 분석은 법률 자문이 아니에요.
            <br />
            중요한 결정 전에는 전문가와 상의하세요.
          </p>
        </div>
      </div>
    </TabLayout>
  )
}
