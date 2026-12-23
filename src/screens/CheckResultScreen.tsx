import { useEffect, useRef, useState } from 'react'
import {
  CHECK_POLL_MS,
  CheckError,
  getCheck,
  type CheckInput,
  type CheckItem,
  type CheckResult,
} from '../api/checks'
import { Badge } from '../components/Badge'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { CheckItemCard } from '../components/CheckItemCard'
import { Icon } from '../components/Icon'
import { TopBar } from '../components/TopBar'
import { GROUPS, INFO_IDS, ITEM_LABEL, PUBLIC_LINKS, formatInfoValue } from '../data/checklist'
import { monthDay, readWon } from '../lib/money'
import './CheckResultScreen.css'

type Props = {
  checkId: string
  accessToken: string
  /** 이 탭에서 입력한 값. 결과 응답에 주소가 없어서 화면이 들고 온다 */
  input: CheckInput | null
  onBack: () => void
  /** 1단계 결과 → 등기부로 상세 확인 (08-3) */
  onRegistry: () => void
  /** 실패 → 입력 화면에서 다시 확인 */
  onRetry: () => void
  onUnauthorized: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'processing' }
  | { kind: 'completed'; result: CheckResult }
  | { kind: 'failed' }
  | { kind: 'error'; message: string }

/** 08-1 체크리스트 결과 · 확인 중 · 실패 (docs/design-harness.md 5-4) */
export function CheckResultScreen({
  checkId,
  accessToken,
  input,
  onBack,
  onRegistry,
  onRetry,
  onUnauthorized,
}: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const unauthorized = useRef(onUnauthorized)
  useEffect(() => {
    unauthorized.current = onUnauthorized
  })

  // 3초마다 조회하고 COMPLETED·FAILED 가 오거나 화면을 떠나면 멈춘다
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const check = await getCheck(checkId, accessToken)
        if (cancelled) return
        if (check.status === 'COMPLETED' && check.result)
          return setState({ kind: 'completed', result: check.result })
        if (check.status === 'FAILED') return setState({ kind: 'failed' })
        setState({ kind: 'processing' })
        timer = setTimeout(() => void poll(), CHECK_POLL_MS)
      } catch (e) {
        if (cancelled) return
        if (e instanceof CheckError && e.code === 'UNAUTHORIZED') return unauthorized.current()
        setState({
          kind: 'error',
          message:
            e instanceof CheckError && e.code === 'CHECK_NOT_FOUND'
              ? '확인 결과를 찾을 수 없어요.'
              : '확인 결과를 불러오지 못했어요.',
        })
      }
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [checkId, accessToken, attempt])

  if (state.kind === 'loading' || state.kind === 'processing') {
    return (
      <div className="cres">
        <TopBar title="체크리스트 결과" onBack={onBack} />
        <div className="cres__center" role="status">
          <span className="cres__spinner" aria-hidden="true">
            <Icon name="loader" size={32} strokeWidth={2} />
          </span>
          <h2 className="t-title-1">
            {state.kind === 'loading' ? '결과를 불러오고 있어요' : '공공 데이터를 확인하고 있어요'}
          </h2>
          {state.kind === 'processing' && (
            <p className="t-body-2 cres__muted">
              등기부를 올렸다면 30초 정도 걸려요.
              <br />
              화면을 나가도 체크리스트 탭의 내 확인 내역에서 다시 볼 수 있어요.
            </p>
          )}
        </div>
      </div>
    )
  }

  if (state.kind === 'failed') {
    return (
      <div className="cres">
        <TopBar title="체크리스트 결과" onBack={onBack} />
        <div className="cres__center" role="alert">
          <span className="cres__hero cres__hero--warning" aria-hidden="true">
            <Icon name="warn" size={32} />
          </span>
          <h2 className="t-title-1">확인을 마치지 못했어요</h2>
          <p className="t-body-2 cres__muted">
            잠시 후 다시 시도해 주세요.
            <br />
            등기부로 확인하던 중이었다면 등기부를 다시 올려야 해요.
          </p>
        </div>
        <BottomCTA onClick={onRetry}>다시 확인하기</BottomCTA>
      </div>
    )
  }

  if (state.kind === 'error') {
    return (
      <div className="cres">
        <TopBar title="체크리스트 결과" onBack={onBack} />
        <div className="cres__center" role="alert">
          <h2 className="t-title-1">{state.message}</h2>
          <Button
            variant="secondary"
            onClick={() => {
              setState({ kind: 'loading' })
              setAttempt((n) => n + 1)
            }}
          >
            다시 불러오기
          </Button>
        </div>
      </div>
    )
  }

  const { result } = state
  const { checked, passed, missing } = result.score
  const failed = checked - passed
  const byId = new Map<string, CheckItem>(result.items.map((i) => [i.id, i]))
  const stage1 = result.grade === null

  return (
    <div className="cres">
      <TopBar title="체크리스트 결과" onBack={onBack} />
      <div className="cres__body">
        <section className="cres__summary" aria-labelledby="cres-title">
          {input && (
            <p className="t-body-3 cres__muted">
              {input.address} · 보증금 {readWon(input.deposit)} · 계약일{' '}
              {monthDay(input.contractDate)}
            </p>
          )}
          {result.grade && (
            <p className="cres__grade">
              <span className="cres__grade-text t-title-2">{result.grade}</span>
              <span className="t-body-3 cres__muted">공공기관 기준 확인 결과</span>
            </p>
          )}
          <h2 id="cres-title" className="t-h3">
            {checked + missing}개 중 {checked}개 확인, <br />
            {passed}개 통과
          </h2>
          <div className="cres__bar" aria-hidden="true">
            {passed > 0 && <span className="cres__bar-pass" style={{ flexGrow: passed }} />}
            {failed > 0 && <span className="cres__bar-fail" style={{ flexGrow: failed }} />}
            {missing > 0 && <span className="cres__bar-unknown" style={{ flexGrow: missing }} />}
          </div>
          <div className="cres__badges">
            <Badge tone="safe">기준 통과 {passed}</Badge>
            <Badge tone="warning">기준 미통과 {failed}</Badge>
            <Badge tone="neutral" icon="info">
              확인 못 함 {missing}
            </Badge>
          </div>
          {result.registry_viewed_on && (
            <p className="t-label-m cres__secondary">
              {monthDay(result.registry_viewed_on)} 열람한 등기부 기준
            </p>
          )}
          <p className="cres__notice t-body-2">{result.notice}</p>
        </section>

        {stage1 && input && (
          <section className="cres__upsell" aria-labelledby="cres-upsell">
            <h3 id="cres-upsell" className="t-title-2">
              등기부를 올리면 더 확인할 수 있어요
            </h3>
            <p className="t-body-2 cres__secondary">
              앞선 담보·권리 제한 등기·최근 소유권 이전·선순위 채권 비율을 확인하고, 공공기관 기준
              확인 결과(등급)가 나와요.
            </p>
          </section>
        )}

        {GROUPS.map((g) => {
          const items = g.ids.map((id) => byId.get(id)).filter((i): i is CheckItem => !!i)
          if (items.length === 0) return null
          return (
            <section key={g.title} className="cres__group" aria-label={g.title}>
              <div className="cres__group-head">
                <h3 className="t-title-2">{g.title}</h3>
                <p className="t-body-3 cres__muted">{g.sub}</p>
              </div>
              <ul className="cres__card">
                {items.map((item) => (
                  <CheckItemCard key={item.id} item={item} />
                ))}
              </ul>
            </section>
          )
        })}

        <section className="cres__group" aria-labelledby="cres-info">
          <div className="cres__group-head">
            <h3 id="cres-info" className="t-title-2">
              함께 알아 두세요
            </h3>
            <p className="t-body-3 cres__muted">기준 통과·미통과로 세지 않는 안내예요</p>
          </div>
          {INFO_IDS.map((id) => byId.get(id))
            .filter((i): i is CheckItem => !!i)
            .map((item) => (
              <div key={item.id} className="cres__info">
                <h4 className="t-title-2">{ITEM_LABEL[item.id]}</h4>
                {formatInfoValue(item) && (
                  <p className="t-label-m tabular">{formatInfoValue(item)}</p>
                )}
                {item.evidence && <p className="t-body-2 cres__secondary">{item.evidence}</p>}
                {item.source && <p className="t-caption cres__muted">{item.source}</p>}
              </div>
            ))}
        </section>

        <section className="cres__group" aria-labelledby="cres-public">
          <h3 id="cres-public" className="t-title-2">
            공공기관 공식 안내
          </h3>
          <ul className="cres__card cres__links">
            {PUBLIC_LINKS.map((l) => (
              <li key={l.name}>
                <a href={l.url} target="_blank" rel="noreferrer" className="cres__link">
                  <span>
                    <span className="t-title-2">{l.name}</span>
                    <span className="t-body-3 cres__muted">{l.desc}</span>
                  </span>
                  <Icon name="external" size={18} />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <p className="t-body-3 cres__muted cres__disclaimer">{result.disclaimer}</p>
      </div>
      {stage1 && input && <BottomCTA onClick={onRegistry}>등기부로 상세 확인하기</BottomCTA>}
    </div>
  )
}
