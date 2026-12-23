import { useState, type FormEvent } from 'react'
import { USER_CHECK_KEYS, type CheckInput, type UserCheckKey } from '../api/checks'
import { BottomCTA } from '../components/BottomCTA'
import { Icon } from '../components/Icon'
import { SegmentedControl } from '../components/SegmentedControl'
import { TextField } from '../components/TextField'
import { TopBar } from '../components/TopBar'
import { HUG_PORTAL_URL } from '../data/checklist'
import { formatNumber, isFullDate, parseWon, readWon } from '../lib/money'
import './ChecklistInputScreen.css'

type Answer = 'yes' | 'no' | 'unknown'
const ANSWERS: { value: Answer; label: string }[] = [
  { value: 'yes', label: '예' },
  { value: 'no', label: '아니요' },
  { value: 'unknown', label: '모름' },
]
/** 예 = true, 아니요 = false, 모름 = null (모름을 false로 바꾸지 않는다) */
const toValue = (a: Answer) => (a === 'yes' ? true : a === 'no' ? false : null)
const toAnswer = (v: boolean | null | undefined): Answer =>
  v === true ? 'yes' : v === false ? 'no' : 'unknown'

const QUESTIONS: Record<UserCheckKey, { q: string; hint?: string }> = {
  contract_party: { q: '계약할 사람이 등기부의 소유자와 같나요?', hint: '이름은 입력하지 않아요' },
  deposit_account: { q: '보증금을 소유자 명의 계좌로 보내나요?' },
  tax_arrears: { q: '집주인의 세금 체납이 없는 걸 확인했나요?', hint: '납세증명서로 확인해요' },
  landlord_hug_list: { q: 'HUG 임대인 보증사고 이력을 조회했나요?' },
}

type Props = {
  /** 다시 확인할 때 이전 입력값 */
  initial?: CheckInput | null
  onBack: () => void
  /** 실패하면 Error 를 던진다. message 가 화면에 그대로 보인다 */
  onSubmit: (input: CheckInput) => Promise<void>
}

const wonText = (n: number | null | undefined) => (n == null ? '' : formatNumber(n))

/** 08 체크리스트 입력 (1단계 · 기본 확인). docs/design-harness.md 5-3 */
export function ChecklistInputScreen({ initial, onBack, onSubmit }: Props) {
  const [address, setAddress] = useState(initial?.address ?? '')
  const [unit, setUnit] = useState('')
  const [deposit, setDeposit] = useState(wonText(initial?.deposit))
  const [rent, setRent] = useState(wonText(initial?.monthlyRent))
  const [contractDate, setContractDate] = useState(initial?.contractDate ?? '')
  const [others, setOthers] = useState(wonText(initial?.otherDeposits))
  const [answers, setAnswers] = useState<Record<UserCheckKey, Answer>>(() => {
    const a = {} as Record<UserCheckKey, Answer>
    for (const k of USER_CHECK_KEYS) a[k] = toAnswer(initial?.userChecks[k])
    return a
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const depositWon = parseWon(deposit)
  const rentWon = parseWon(rent)
  const othersWon = parseWon(others)
  const dateOk = isFullDate(contractDate)
  const ready = address.trim() !== '' && depositWon !== null && rentWon !== null && dateOk

  const missing = [
    address.trim() === '' && '주소',
    depositWon === null && '보증금',
    rentWon === null && '월세',
    !dateOk && '계약일',
  ].filter(Boolean)

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!ready || busy || depositWon === null || rentWon === null) return
    setBusy(true)
    setError(null)
    const userChecks = {} as CheckInput['userChecks']
    for (const k of USER_CHECK_KEYS) userChecks[k] = toValue(answers[k])
    try {
      await onSubmit({
        address: [address.trim(), unit.trim()].filter(Boolean).join(' '),
        deposit: depositWon,
        monthlyRent: rentWon,
        contractDate,
        otherDeposits: othersWon,
        userChecks,
      })
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : '확인을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.',
      )
    } finally {
      setBusy(false)
    }
  }

  const money = (setter: (v: string) => void) => (v: string) => {
    const n = parseWon(v)
    setter(n === null ? '' : formatNumber(n))
  }

  return (
    <form className="checkin" onSubmit={submit} noValidate>
      <TopBar title="체크리스트" onBack={onBack} backDisabled={busy} />
      <div className="checkin__body">
        <div className="checkin__headline">
          <h2 className="t-h3">
            확인할 집과 계약 조건을
            <br />
            입력해 주세요
          </h2>
          <p className="t-body-2 checkin__muted">
            먼저 등기부 없이 공공 데이터로 확인해요. 등기부는 결과를 본 뒤에 올려도 돼요.
          </p>
        </div>

        <fieldset className="checkin__fields" disabled={busy}>
          <legend className="sr-only">집과 계약 조건</legend>
          <TextField
            label="주소"
            placeholder="도로명 또는 지번 주소"
            autoComplete="off"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <TextField
            label="동·호수"
            placeholder="예: 301호"
            autoComplete="off"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          />
          <div className="checkin__row">
            <TextField
              label="보증금 (원)"
              inputMode="numeric"
              placeholder="0"
              value={deposit}
              onChange={(e) => money(setDeposit)(e.target.value)}
              hint={depositWon ? readWon(depositWon) : undefined}
            />
            <TextField
              label="월세 (원)"
              inputMode="numeric"
              placeholder="0"
              value={rent}
              onChange={(e) => money(setRent)(e.target.value)}
              hint={rentWon ? readWon(rentWon) : '전세면 0'}
            />
          </div>
          <TextField
            label="계약일"
            type="date"
            value={contractDate}
            onChange={(e) => setContractDate(e.target.value)}
            hint="연·월·일을 모두 골라 주세요"
          />
          <TextField
            label="다른 임차인 보증금 합계 (선택)"
            inputMode="numeric"
            placeholder="모르면 비워 두세요"
            value={others}
            onChange={(e) => money(setOthers)(e.target.value)}
            hint={
              othersWon === null
                ? '다가구 주택이면 먼저 들어온 세입자들의 보증금 합계예요. 없다는 걸 확인했다면 0을 적어 주세요.'
                : othersWon === 0
                  ? '다른 임차인 보증금이 없다고 확인했어요.'
                  : readWon(othersWon)
            }
          />
        </fieldset>

        <fieldset className="checkin__checks" disabled={busy}>
          <legend className="checkin__legend">
            <span className="t-title-2">직접 확인한 것</span>
            <span className="t-label-s checkin__muted">선택</span>
          </legend>
          <p className="t-body-2 checkin__secondary">
            공공 데이터로 알 수 없는 4가지예요. 확인하지 않았다면 모름으로 두세요.
          </p>
          <ul className="checkin__list">
            {USER_CHECK_KEYS.map((k) => (
              <li key={k} className="checkin__check">
                <p className="t-body-1">{QUESTIONS[k].q}</p>
                {QUESTIONS[k].hint && (
                  <p className="t-body-3 checkin__muted">{QUESTIONS[k].hint}</p>
                )}
                {k === 'landlord_hug_list' && (
                  <a
                    className="checkin__link t-label-m"
                    href={HUG_PORTAL_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    HUG 안심전세포털에서 조회하기
                    <Icon name="external" size={14} strokeWidth={2} />
                  </a>
                )}
                <SegmentedControl
                  label={QUESTIONS[k].q}
                  options={ANSWERS}
                  value={answers[k]}
                  onChange={(v) => setAnswers((a) => ({ ...a, [k]: v }))}
                />
              </li>
            ))}
          </ul>
          <p className="t-body-3 checkin__muted">이름·연락처는 서버로 보내지 않아요.</p>
        </fieldset>
      </div>

      {error && (
        <p className="checkin__error t-body-2" role="alert">
          <Icon name="warn" size={18} strokeWidth={2} />
          {error}
        </p>
      )}
      <BottomCTA
        type="submit"
        disabled={!ready || busy}
        busy={busy}
        info={ready ? null : `${missing.join('·')}을(를) 입력하면 버튼이 켜져요`}
      >
        {busy ? '접수하는 중…' : '기본 확인하기'}
      </BottomCTA>
    </form>
  )
}
