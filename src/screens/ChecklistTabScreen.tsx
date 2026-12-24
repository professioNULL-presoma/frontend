import { useEffect, useEffectEvent, useState } from 'react'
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

type History = { items: CheckSummary[]; page: number; hasNext: boolean }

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
  const [request, setRequest] = useState({ accessToken, page: 0 })
  const [response, setResponse] = useState<{
    accessToken: string
    request: typeof request
    history?: History
    error: boolean
  }>()
  const unauthorized = useEffectEvent(onUnauthorized)
  const current = response?.accessToken === accessToken ? response : undefined
  const history = current?.history
  const loading = current?.request !== request
  const refresh = () => setRequest({ accessToken, page: 0 })
  const pageNumber = request.accessToken === accessToken ? request.page : 0

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const page = pageNumber
          ? await listChecks(accessToken, pageNumber)
          : await listChecks(accessToken)
        if (cancelled) return
        if (
          !Array.isArray(page.items) ||
          page.items.some(
            (row) =>
              !row?.checkId ||
              !Object.hasOwn(STATUS, row.status) ||
              !Number.isFinite(Date.parse(row.createdAt)),
          )
        ) {
          throw new Error('확인 내역의 형식이 올바르지 않아요.')
        }
        setResponse((old) => {
          // 계정이 바뀌면 첫 쪽부터 시작한다. 페이지 경계의 중복 행은 한 번만 보여 준다.
          const previous = pageNumber && old?.accessToken === accessToken ? old.history : undefined
          const rows = new Map(previous?.items.map((item) => [item.checkId, item]))
          for (const item of page.items) rows.set(item.checkId, item)
          return {
            accessToken,
            request,
            history: { ...page, items: [...rows.values()] },
            error: false,
          }
        })
      } catch (e) {
        if (cancelled) return
        if (e instanceof CheckError && e.code === 'UNAUTHORIZED') return unauthorized()
        setResponse((old) => ({
          accessToken,
          request,
          history: old?.accessToken === accessToken ? old.history : undefined,
          error: true,
        }))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [accessToken, request, pageNumber])

  return (
    <TabLayout
      active="checklist"
      onSelect={(tab) => (tab === 'checklist' ? refresh() : onSelectTab(tab))}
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
          <div className="cltab__heading">
            <h3 id="cltab-history" className="t-title-2">
              내 확인 내역
            </h3>
            {history && (
              <Button variant="secondary" size="m" disabled={loading} onClick={refresh}>
                새로고침
              </Button>
            )}
          </div>
          {!history && loading && (
            <ul className="cltab__list" aria-busy="true" aria-label="내역 불러오는 중">
              {[0, 1, 2].map((i) => (
                <li key={i} className="cltab__skeleton" />
              ))}
            </ul>
          )}
          {!loading && current?.error && (
            <div className="cltab__empty" role="alert">
              <p className="t-title-2">내 확인 내역을 불러오지 못했어요</p>
              <Button
                variant="secondary"
                size="m"
                onClick={() => setRequest({ accessToken, page: pageNumber })}
              >
                다시 시도
              </Button>
            </div>
          )}
          {history && history.items.length === 0 && (
            <p className="t-body-2 cltab__muted cltab__empty">아직 확인한 집이 없어요.</p>
          )}
          {history && history.items.length > 0 && (
            <>
              <ul className="cltab__list" aria-labelledby="cltab-history">
                {history.items.map((c) => {
                  // 이전 기록과 구버전 서버는 이 세션에서 접수한 같은 건만 보완한다.
                  const saved = typeof c.address === 'string' ? c.address.trim() : ''
                  const address =
                    saved || loadCheckInput(c.checkId)?.address?.trim() || '체크리스트 확인'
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
              {history.hasNext && (
                <Button
                  variant="secondary"
                  size="m"
                  disabled={loading}
                  aria-busy={loading && pageNumber > 0}
                  onClick={() => setRequest({ accessToken, page: history.page + 1 })}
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
