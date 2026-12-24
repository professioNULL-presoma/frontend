import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckError, USER_CHECK_KEYS, type CheckInput, type UserCheckKey } from '../api/checks'
import { AddressFields } from '../components/AddressFields'
import { restoreAddress, validateAddress } from '../components/addressInput'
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
  tax_arrears: {
    q: '납세증명서 등으로 확인했을 때 집주인의 세금 체납이 없었나요?',
    hint: '체납이 있으면 ‘아니요’, 확인하지 못했으면 ‘모름’을 선택해 주세요.',
  },
  landlord_hug_list: {
    q: 'HUG에서 조회했을 때 임대인 보증사고 이력이 없었나요?',
    hint: '이력이 없으면 ‘예’, 있으면 ‘아니요’를 선택해 주세요. 조회하지 않았거나 결과를 모르면 ‘모름’으로 두세요.',
  },
}

type Props = {
  /** 다시 확인할 때 이전 입력값 */
  initial?: CheckInput | null
  onBack: () => void
  /** 화면용 문구가 있는 CheckError만 그대로 표시한다. */
  onSubmit: (input: CheckInput) => Promise<void>
}

/** 마지막 낱말의 받침에 맞춰 을/를을 붙인다. 예) 계약일을, 주소를 */
const objectParticle = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? '을' : '를'
}

const wonText = (n: number | null | undefined) => (n == null ? '' : formatNumber(n))

// 잘못된 금액을 고칠 수 있도록 입력 도중에는 그대로 두고, 유효할 때만 쉼표를 정리한다.
function wonField(text: string, setText: (text: string) => void) {
  const won = parseWon(text)
  return {
    won,
    field: {
      inputMode: 'numeric' as const,
      value: text,
      error: text.trim() && won === null ? '원 단위 정수로 입력해 주세요. 예) 10,000' : undefined,
      onChange: (e: ChangeEvent<HTMLInputElement>) => setText(e.target.value),
      onFocus: () => {
        if (won !== null) setText(String(won))
      },
      onBlur: () => {
        if (won !== null) setText(formatNumber(won))
      },
    },
  }
}

/** 08 체크리스트 입력 (1단계 · 기본 확인). docs/design-harness.md 5-3 */
export function ChecklistInputScreen({ initial, onBack, onSubmit }: Props) {
  const [fields, setFields] = useState(() => restoreAddress(initial?.address))
  const { address, errors } = validateAddress(fields)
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
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const { won: depositWon, field: depositField } = wonField(deposit, setDeposit)
  const { won: rentWon, field: rentField } = wonField(rent, setRent)
  const { won: othersWon, field: othersField } = wonField(others, setOthers)
  const moneyError = depositField.error ?? rentField.error ?? othersField.error
  const dateOk = isFullDate(contractDate)
  const ready = address !== null && depositWon !== null && rentWon !== null && !moneyError && dateOk

  const missing = [
    !fields.base.trim() && '주소',
    depositWon === null && '보증금',
    rentWon === null && '월세',
    !dateOk && '계약일',
  ].filter((w): w is string => typeof w === 'string')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || !address || submitting.current || depositWon === null || rentWon === null) return
    submitting.current = true
    setBusy(true)
    setError(null)
    const userChecks = {} as CheckInput['userChecks']
    for (const k of USER_CHECK_KEYS) userChecks[k] = toValue(answers[k])
    try {
      await onSubmit({
        address,
        deposit: depositWon,
        monthlyRent: rentWon,
        contractDate,
        otherDeposits: othersWon,
        userChecks,
      })
    } catch (err) {
      setError(
        err instanceof CheckError && err.message
          ? err.message
          : '확인을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.',
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <form className="checkin" onSubmit={submit} onChange={() => setError(null)} noValidate>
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
          <AddressFields value={fields} onChange={setFields} />
          <div className="checkin__row">
            <TextField
              label="보증금 (원)"
              {...depositField}
              required
              placeholder="0"
              hint={depositWon !== null ? readWon(depositWon) : undefined}
            />
            <TextField
              label="월세 (원)"
              {...rentField}
              required
              placeholder="0"
              hint={rentWon ? readWon(rentWon) : '전세면 0'}
            />
          </div>
          <TextField
            label="계약일"
            type="date"
            required
            value={contractDate}
            onChange={(e) => setContractDate(e.target.value)}
            error={contractDate && !dateOk ? '계약일의 연·월·일을 확인해 주세요.' : undefined}
            hint="연·월·일을 모두 골라 주세요"
          />
          <div className="checkin__others">
            <TextField
              label="다른 임차인 보증금 합계 (선택)"
              {...othersField}
              placeholder="모르면 비워 두세요"
              hint={
                othersWon === null
                  ? '모르면 비워 두고, 없다고 확인한 경우에만 0을 적어 주세요.'
                  : othersWon === 0
                    ? '다른 임차인 보증금이 없다고 확인했어요.'
                    : readWon(othersWon)
              }
            />
            <p className="t-body-3 checkin__secondary">
              본인을 뺀 다른 임차인 전체의 보증금을 원 단위로 더해 주세요. 다가구는 건물 전체,
              다세대·오피스텔은 해당 호실이 기준이에요. 등기된 금액도 한 번만 더하고, 등기부에
              내역이 없다는 이유만으로 0을 적지 마세요.
            </p>
          </div>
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
                  onChange={(v) => {
                    setError(null)
                    setAnswers((a) => ({ ...a, [k]: v }))
                  }}
                />
              </li>
            ))}
          </ul>
          <p className="t-body-3 checkin__muted">이름·연락처는 서버로 보내지 않아요.</p>
        </fieldset>
      </div>

      <BottomCTA
        error={error}
        type="submit"
        disabled={!ready || busy}
        busy={busy}
        info={
          ready
            ? null
            : !address && fields.base.trim()
              ? (errors.base ?? errors.dong ?? errors.ho)
              : (moneyError ??
                `${missing.join('·')}${objectParticle(missing.at(-1) ?? '')} 입력하면 버튼이 켜져요`)
        }
      >
        {busy ? '접수하는 중…' : '기본 확인하기'}
      </BottomCTA>
    </form>
  )
}
