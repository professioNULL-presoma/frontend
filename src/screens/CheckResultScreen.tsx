import { useEffect, useEffectEvent, useState } from 'react'
import {
  CHECK_POLL_MS,
  CheckError,
  getCheck,
  isDetailedCheck,
  type CheckInput,
  type CheckItem,
  type CheckResult,
} from '../api/checks'
import { Badge } from '../components/Badge'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { CheckItemCard, LegalRefs } from '../components/CheckItemCard'
import { Icon } from '../components/Icon'
import { TopBar } from '../components/TopBar'
import {
  GROUPS,
  INFO_IDS,
  ITEM_LABEL,
  PUBLIC_LINKS,
  formatInfoValue,
  registryIssue,
  type RegistryIssue,
} from '../data/checklist'
import { monthDay, readWon } from '../lib/money'
import './CheckResultScreen.css'

/** 등기부 항목을 확인하지 못한 이유별 안내. 읽었는데 호수만 다른 경우를 '읽지 못함'으로 말하지 않는다 */
const ISSUE_COPY: Record<RegistryIssue, { title: string; body: string }> = {
  mismatch: {
    title: '입력한 동·호와 등기부가 달라요',
    body: '등기부는 읽었지만 표제부의 동·층·호가 입력한 주소와 달라요. 동·호를 잘못 입력했다면 주소를 고치고, 다른 호실의 등기부였다면 맞는 등기부를 다시 올려 주세요.',
  },
  unmatched: {
    title: '등기부와 주소를 맞춰 보지 못했어요',
    body: '등기부는 읽었지만 동·호를 대조하지 못했어요. 주소에 동·호를 정확히 적었는지, 등기부 표제부에 호수가 있는지 확인해 주세요.',
  },
  unreadable: {
    title: '등기부를 읽지 못했어요',
    body: '등기부에서 글자를 선택할 수 있는지, 주소와 동·호가 맞는지 확인해 주세요.',
  },
}

type Props = {
  checkId: string
  accessToken: string
  /** 현재 세션에서만 보증금·계약일 표시와 재접수에 사용한다. */
  input: CheckInput | null
  onBack: () => void
  /** 기본 확인 후 등기부 제출 또는 상세 확인 실패 후 재제출 */
  onRegistry: () => void
  /** 실패 → 입력 화면에서 다시 확인 */
  onRetry: () => void
  onUnauthorized: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'processing'; address: string }
  | { kind: 'completed'; result: CheckResult; address: string }
  | { kind: 'failed'; address: string }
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
  const [snapshot, setSnapshot] = useState<{ checkId: string; accessToken: string; state: State }>()
  const state: State =
    snapshot?.checkId === checkId && snapshot.accessToken === accessToken
      ? snapshot.state
      : { kind: 'loading' }
  const [attempt, setAttempt] = useState(0)
  const unauthorized = useEffectEvent(onUnauthorized)

  // 3초마다 조회하고 COMPLETED·FAILED 가 오거나 화면을 떠나면 멈춘다
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const setState = (state: State) => setSnapshot({ checkId, accessToken, state })
    const poll = async () => {
      try {
        const check = await getCheck(checkId, accessToken)
        if (cancelled) return
        if (check.checkId !== checkId)
          return setState({ kind: 'error', message: '확인 결과를 불러오지 못했어요.' })
        const address = typeof check.address === 'string' ? check.address.trim() : ''
        if (
          check.status === 'COMPLETED' &&
          check.result?.score &&
          typeof check.result.notice === 'string' &&
          check.result.notice.trim() &&
          typeof check.result.disclaimer === 'string' &&
          check.result.disclaimer.trim() &&
          Array.isArray(check.result.items)
        )
          return setState({
            kind: 'completed',
            result: check.result,
            address,
          })
        if (check.status === 'FAILED') return setState({ kind: 'failed', address })
        if (check.status !== 'PROCESSING')
          return setState({ kind: 'error', message: '확인 결과를 불러오지 못했어요.' })
        setState({ kind: 'processing', address })
        timer = setTimeout(() => void poll(), CHECK_POLL_MS)
      } catch (e) {
        if (cancelled) return
        if (e instanceof CheckError && e.code === 'UNAUTHORIZED') return unauthorized()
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
          {state.kind === 'processing' && state.address && (
            <p className="t-body-2">{state.address}</p>
          )}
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

  const submitted = isDetailedCheck(checkId)
  if (state.kind === 'failed') {
    const reupload = submitted && input
    return (
      <div className="cres">
        <TopBar title="체크리스트 결과" onBack={onBack} />
        <div className="cres__center" role="alert">
          <span className="cres__hero cres__hero--warning" aria-hidden="true">
            <Icon name="warn" size={32} />
          </span>
          <h2 className="t-title-1">확인을 마치지 못했어요</h2>
          {state.address && <p className="t-body-2">{state.address}</p>}
          <p className="t-body-2 cres__muted">
            잠시 후 다시 시도해 주세요.
            <br />
            등기부로 확인하던 중이었다면 등기부를 다시 올려야 해요.
          </p>
        </div>
        {reupload ? (
          <BottomCTA onClick={onRegistry}>등기부 다시 올리기</BottomCTA>
        ) : (
          <BottomCTA onClick={onRetry}>다시 확인하기</BottomCTA>
        )}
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
              setSnapshot(undefined)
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
  const address = state.address || input?.address
  const { checked, passed, missing } = result.score
  const failed = checked - passed
  const byId = new Map<string, CheckItem>(result.items.map((i) => [i.id, i]))
  // 이전 세션의 내역에는 제출 여부가 없다. 열람일과 등기 항목 판독 흔적도 확인한다.
  const issue = registryIssue(result.items)
  const unreadable = issue !== null
  const detailed = submitted || !!result.registry_viewed_on || unreadable
  const noGrade = result.grade == null
  const canUpload = input && (detailed || submitted === false)
  // 엔진이 미제출과 판독 실패에 공통으로 보내는 확정 표현만 바꾼다. 열람일·호수 안내는 보존한다.
  const notice = noGrade
    ? result.notice.replace(
        '등기부를 올리면 근저당과 권리 제한까지 확인해 등급을 알려 드립니다.',
        '등기부 항목을 하나라도 확인해야 등급을 표시합니다.',
      )
    : result.notice

  return (
    <div className="cres">
      <TopBar title="체크리스트 결과" onBack={onBack} />
      <div className="cres__body">
        <section className="cres__summary" aria-labelledby="cres-title">
          {address && (
            <p className="t-body-3 cres__muted">
              {address}
              {input && (
                <>
                  {' '}
                  · 보증금 {readWon(input.deposit)} · 계약일 {monthDay(input.contractDate)}
                </>
              )}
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
          <p className="cres__notice t-body-2">{notice}</p>
        </section>

        {noGrade && (
          <section className="cres__upsell" aria-labelledby="cres-upsell">
            <h3 id="cres-upsell" className="t-title-2">
              {detailed
                ? issue
                  ? ISSUE_COPY[issue].title
                  : '등기부 항목을 확인하지 못했어요'
                : canUpload
                  ? '등기부로 더 확인할 수 있어요'
                  : '등기부 항목은 확인되지 않았어요'}
            </h3>
            <p className="t-body-2 cres__secondary">
              {detailed
                ? issue
                  ? ISSUE_COPY[issue].body
                  : '등기부에서 글자를 선택할 수 있는지, 주소와 동·호가 맞는지 확인해 주세요.'
                : '등기부로 앞선 담보·권리 제한 등기·최근 소유권 이전을 확인해요. 읽지 못한 항목은 확인 건수에서 빠져요.'}
              {!canUpload && ' 주소와 계약 조건을 다시 입력한 뒤 등기부를 올려 주세요.'}
            </p>
            {detailed && input && (
              <Button variant="secondary" size="m" onClick={onRetry}>
                주소와 계약 조건 수정하기
              </Button>
            )}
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
                <LegalRefs item={item} />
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
      {noGrade &&
        (canUpload ? (
          <BottomCTA onClick={onRegistry}>
            {detailed ? '등기부 다시 올리기' : '등기부로 상세 확인하기'}
          </BottomCTA>
        ) : (
          <BottomCTA onClick={onRetry}>계약 조건 다시 입력하기</BottomCTA>
        ))}
    </div>
  )
}
