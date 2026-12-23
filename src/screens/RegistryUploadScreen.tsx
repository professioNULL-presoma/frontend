import { useRef, useState, type ChangeEvent } from 'react'
import { CheckError, MAX_REGISTRY_BYTES, isCheckMock, type CheckInput } from '../api/checks'
import { BottomCTA } from '../components/BottomCTA'
import { Button } from '../components/Button'
import { Checkbox } from '../components/Checkbox'
import { Icon } from '../components/Icon'
import { TermsSheet } from '../components/TermsSheet'
import { TopBar } from '../components/TopBar'
import { monthDay, readWon } from '../lib/money'
import './RegistryUploadScreen.css'

/** 등기부 PDF의 개인정보를 가린다 (예준 #41). 가린 파일과 가린 곳 수를 돌려준다 */
export type MaskRegistry = (file: File) => Promise<{ file: File; maskedCount: number }>

type Masked = { file: File; maskedCount: number | null }

type Props = {
  /** 1단계 입력값. 없으면(다른 탭에서 연 결과 등) 처음부터 입력해야 한다 */
  input: CheckInput | null
  accessToken: string
  maskRegistry?: MaskRegistry
  onBack: () => void
  /** 입력 화면으로 (1단계 입력값이 없을 때) */
  onRestart: () => void
  onLoginRequired: () => void
  /** 실패하면 Error 를 던진다. message 가 화면에 그대로 보인다 */
  onSubmit: (file: File, consentDocumentId: string) => Promise<void>
}

/** 08-3 등기부로 상세 확인 (2단계). docs/design-harness.md 5-3 "2단계" */
export function RegistryUploadScreen({
  input,
  accessToken,
  maskRegistry,
  onBack,
  onRestart,
  onLoginRequired,
  onSubmit,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [masked, setMasked] = useState<Masked | null>(null)
  const [masking, setMasking] = useState(false)
  const [consentId, setConsentId] = useState<string | null>(null)
  const [termsOpen, setTermsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!input) {
    return (
      <div className="regup">
        <TopBar title="등기부로 상세 확인" onBack={onBack} />
        <div className="regup__empty">
          <h2 className="t-title-1">처음 입력한 내용을 찾지 못했어요</h2>
          <p className="t-body-2 regup__muted">
            주소·보증금·계약일을 다시 입력한 뒤 등기부를 올려 주세요.
          </p>
          <Button onClick={onRestart}>다시 입력하기</Button>
        </div>
      </div>
    )
  }

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setMasked(null)
    if (file.type !== 'application/pdf') return setError('PDF 파일만 올릴 수 있어요.')
    if (file.size === 0 || file.size > MAX_REGISTRY_BYTES)
      return setError('20MB 이하 PDF를 올려 주세요.')
    if (!maskRegistry) {
      // 마스킹(#41)이 붙기 전에는 데모(목)에서만 그대로 올린다
      if (isCheckMock) return setMasked({ file, maskedCount: null })
      return setError('개인정보 가리기 기능을 준비 중이에요.')
    }
    setMasking(true)
    try {
      setMasked(await maskRegistry(file))
    } catch {
      setError('개인정보를 가리지 못했어요. 다시 시도해 주세요.')
    } finally {
      setMasking(false)
    }
  }

  const submit = async () => {
    if (!masked || !consentId || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(masked.file, consentId)
    } catch (e) {
      // 동의 버전이 바뀌었으면 다시 동의를 받는다
      if (e instanceof CheckError && e.status === 409) setConsentId(null)
      setError(e instanceof Error && e.message ? e.message : '등기부를 올리지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  const ready = !!masked && !!consentId
  return (
    <div className="regup">
      <TopBar title="등기부로 상세 확인" onBack={onBack} backDisabled={busy} />
      <div className="regup__body">
        <div className="regup__headline">
          <h2 className="t-h3">등기부를 올려 주세요</h2>
          <p className="t-body-2 regup__secondary">
            앞서 입력한 내용으로 다시 확인해요. 앞선 담보·권리 제한 등기·최근 소유권 이전·선순위
            채권 비율이 더해지고, 공공기관 기준 확인 결과(등급)가 나와요.
          </p>
        </div>

        <dl className="regup__input">
          <dt className="t-label-s regup__muted">확인할 집</dt>
          <dd className="t-body-2">{input.address}</dd>
          <dd className="t-body-3 regup__muted">
            보증금 {readWon(input.deposit)} · 월세 {readWon(input.monthlyRent)} · 계약일{' '}
            {monthDay(input.contractDate)}
          </dd>
        </dl>

        <section className="regup__file" aria-labelledby="regup-file">
          <h3 id="regup-file" className="t-title-2">
            등기부 PDF
          </h3>
          {masked ? (
            <div className="regup__picked">
              <span className="regup__file-icon" aria-hidden="true">
                <Icon name="file" size={20} />
              </span>
              <span className="regup__file-text">
                <span className="t-title-2">{masked.file.name}</span>
                <span className="t-body-3 regup__ok">
                  {masked.maskedCount === null
                    ? '데모에서는 가리지 않고 올려요. 가상 등기부만 올려 주세요.'
                    : `개인정보 ${masked.maskedCount}곳을 가렸어요`}
                </span>
              </span>
              <button
                type="button"
                className="regup__change t-label-m"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
              >
                바꾸기
              </button>
            </div>
          ) : (
            <Button
              variant="secondary"
              block
              disabled={masking || busy}
              aria-busy={masking}
              onClick={() => fileRef.current?.click()}
            >
              {masking ? '개인정보를 가리는 중…' : 'PDF 고르기'}
            </Button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => void pick(e)}
            data-testid="registry-input"
          />
          <p className="t-body-3 regup__muted">
            이름·주민등록번호는 올리기 전에 가려요. 가린 PDF 한 개만 올라가요.
          </p>
        </section>

        <p className="regup__note t-body-3">
          계약일에 가까운 날 뗀 등기부일수록 좋아요. 열람일이 계약일보다 30일 넘게 앞서면 결과에
          다시 확인하라는 안내가 붙어요.
        </p>

        <div className="regup__consent">
          <label className="regup__consent-label">
            <Checkbox
              checked={!!consentId}
              aria-haspopup="dialog"
              disabled={busy}
              onChange={(e) => (e.target.checked ? setTermsOpen(true) : setConsentId(null))}
            />
            <span className="t-body-2">등기부 처리 동의 (필수)</span>
          </label>
          <button
            type="button"
            className="regup__terms"
            aria-label="등기부 처리 동의 내용 보기"
            onClick={() => setTermsOpen(true)}
          >
            <Icon name="chevronRight" size={20} strokeWidth={2} />
          </button>
        </div>
      </div>

      {error && (
        <p className="regup__error t-body-2" role="alert">
          <Icon name="warn" size={18} strokeWidth={2} />
          {error}
        </p>
      )}
      <BottomCTA
        onClick={() => void submit()}
        disabled={!ready || busy}
        busy={busy}
        info={!masked ? '등기부 PDF를 골라 주세요' : !consentId ? '동의하면 버튼이 켜져요' : null}
      >
        {busy ? '올리는 중…' : '상세 확인하기'}
      </BottomCTA>
      <TermsSheet
        type={termsOpen ? 'CONTRACT_PROCESSING' : null}
        accessToken={accessToken}
        onLoginRequired={onLoginRequired}
        onClose={() => setTermsOpen(false)}
        agreeLabel="동의하기"
        onAgree={(doc) => {
          setConsentId(doc.id)
          setTermsOpen(false)
        }}
      />
    </div>
  )
}
