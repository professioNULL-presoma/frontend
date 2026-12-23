import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ContractError, type RetakeMode } from '../api/contracts'
import { BottomCTA } from '../components/BottomCTA'
import { Checkbox } from '../components/Checkbox'
import { Icon } from '../components/Icon'
import { TermsSheet, type TermsType } from '../components/TermsSheet'
import { TopBar } from '../components/TopBar'
import './UploadScreen.css'

type Page = { id: string; file: File; previewUrl: string | null }

const consentItems = [
  {
    key: 'privacy',
    title: '개인정보 수집·이용 동의 (필수)',
    sub: '문서에 있는 이름·주소·연락처를 가려 주세요',
  },
  {
    key: 'image',
    title: '계약서 이미지 처리 동의 (필수)',
    sub: '주민등록번호를 가리고 전송할 내용을 확인해 주세요',
  },
] as const
type ConsentKey = (typeof consentItems)[number]['key']

const termsOf: Record<ConsentKey, TermsType> = {
  privacy: 'SIGNUP_PRIVACY',
  image: 'CONTRACT_PROCESSING',
}

const tips = [
  '평평한 곳에 놓고 위에서 찍어요',
  '그림자·빛 반사 없이 찍어요',
  '특약 페이지까지 한 장씩 찍어요',
]

type Props = {
  /** 같은 계약서에 다시 찍어 올리기 (05-1, 분석 실패에서 옴) */
  retake?: boolean
  /** 다시 올리기 화면에 들어올 때 같은 계약서로 올라가는지 확인한다. 'new'면 새 항목이 생긴다고 알린다 */
  checkRetake?: () => Promise<RetakeMode>
  accessToken: string
  onBack?: () => void
  onLoginRequired?: () => void
  /** 실패하면 Error 를 던진다. message 가 화면에 그대로 보인다. */
  onSubmit: (files: File[], consentDocumentId: string) => Promise<void> | void
}

let seq = 0

export function UploadScreen({
  retake = false,
  checkRetake,
  accessToken,
  onBack,
  onLoginRequired,
  onSubmit,
}: Props) {
  const [pages, setPages] = useState<Page[]>([])
  const [retakeMode, setRetakeMode] = useState<RetakeMode | null>(null)
  const checkRef = useRef(checkRetake)
  useEffect(() => {
    let cancelled = false
    checkRef.current?.().then(
      (mode) => {
        if (!cancelled) setRetakeMode(mode)
      },
      // 확인하지 못해도 올릴 때 다시 확인하므로 여기서는 넘어간다
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [])
  const [consent, setConsent] = useState<Partial<Record<ConsentKey, string>>>({})
  const cameraRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 미리보기 URL은 이벤트에서만 만들고 지우며, 화면을 떠날 때 남은 것을 정리한다
  const previewUrls = useRef(new Set<string>())
  useEffect(() => {
    const urls = previewUrls.current
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const addFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const added = Array.from(e.target.files ?? []).map((file) => {
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      if (previewUrl) previewUrls.current.add(previewUrl)
      return { id: `p${++seq}`, file, previewUrl }
    })
    e.target.value = ''
    setPages((prev) => [...prev, ...added])
  }
  const removePage = (id: string) => {
    const target = pages.find((p) => p.id === id)
    if (target?.previewUrl) {
      URL.revokeObjectURL(target.previewUrl)
      previewUrls.current.delete(target.previewUrl)
    }
    setPages((prev) => prev.filter((p) => p.id !== id))
  }

  const allAgreed = consentItems.every((c) => consent[c.key])
  // 보여줄 약관 순서. 체크하려면 약관을 열고 "확인"을 눌러야 하고, "모두 동의하기"는 남은 약관을 차례로 연다.
  const [termsQueue, setTermsQueue] = useState<ConsentKey[]>([])
  const termsKey = termsQueue[0] ?? null
  const [submitting, setSubmitting] = useState(false)
  const submitInProgress = useRef(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const ready = allAgreed && pages.length > 0

  const submit = async () => {
    if (!ready || submitInProgress.current || !consent.image) return
    submitInProgress.current = true
    setSubmitting(true)
    setSubmitError(null)
    try {
      await onSubmit(
        pages.map((p) => p.file),
        consent.image,
      )
    } catch (e) {
      if (e instanceof ContractError && e.code === 'MASKING_RESET') {
        previewUrls.current.forEach((url) => URL.revokeObjectURL(url))
        previewUrls.current.clear()
        setPages([])
        return
      }
      if (
        e instanceof ContractError &&
        ['CONSENT_VERSION_CHANGED', 'CONSENT_REQUIRED', 'INVALID_CONSENT'].includes(e.code)
      ) {
        setConsent((current) => ({ ...current, image: undefined }))
        setTermsQueue(['image'])
      }
      setSubmitError(
        e instanceof Error && e.message
          ? e.message
          : '업로드하지 못했어요. 잠시 후 다시 시도해 주세요.',
      )
    } finally {
      submitInProgress.current = false
      setSubmitting(false)
    }
  }
  const info = !allAgreed
    ? '필수 항목에 모두 동의하면 버튼이 켜져요'
    : pages.length === 0
      ? '계약서를 한 장 이상 올려주세요'
      : null

  return (
    <div className="upload">
      <TopBar
        title={retake ? '다시 올리기' : '계약서 등록'}
        onBack={onBack}
        backDisabled={submitting}
      />

      <div className="upload__body">
        <div className="upload__headline">
          <h2 className="t-h3">{retake ? '계약서를 다시 찍어주세요' : '계약서를 찍어주세요'}</h2>
          <p className="t-body-2 upload__secondary">
            사진이나 PDF를 선택하면 이 기기에서 개인정보를 찾아 가려요. 전송 전에 빠진 곳을 직접
            확인해 주세요.
          </p>
        </div>

        {retakeMode === 'new' && (
          <p className="upload__notice t-body-2" role="note">
            <Icon name="info" size={18} strokeWidth={2} />
            지금은 같은 계약서에 이어서 올릴 수 없어서, 내역에 새 계약서로 추가돼요.
          </p>
        )}

        <section className="upload__tips" aria-labelledby="tips-title">
          <h3 id="tips-title" className="t-label-m">
            잘 찍는 법
          </h3>
          <ul>
            {tips.map((t) => (
              <li key={t} className="t-body-2">
                <Icon name="check" size={20} strokeWidth={2} />
                {t}
              </li>
            ))}
          </ul>
        </section>

        <div className="upload__pickers">
          <button
            type="button"
            className="upload__picker"
            disabled={submitting}
            onClick={() => cameraRef.current?.click()}
          >
            <Icon name="camera" size={28} />
            <span className="t-label-m">카메라로 찍기</span>
          </button>
          <button
            type="button"
            className="upload__picker"
            disabled={submitting}
            onClick={() => fileRef.current?.click()}
          >
            <Icon name="file" size={28} />
            <span className="t-label-m">사진·PDF 선택</span>
          </button>
          <input
            ref={cameraRef}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            hidden
            onChange={addFiles}
            data-testid="camera-input"
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            multiple
            hidden
            onChange={addFiles}
            data-testid="file-input"
          />
        </div>

        {pages.length > 0 && (
          <section className="upload__pages" aria-labelledby="pages-title">
            <div className="upload__pages-head">
              <h3 id="pages-title" className="t-title-2">
                올린 페이지
              </h3>
              <span className="t-label-m upload__count tabular">{pages.length}장</span>
            </div>
            <ol className="upload__thumbs">
              {pages.map((p, i) => (
                <li key={p.id} className="upload__thumb">
                  {p.previewUrl ? (
                    <img src={p.previewUrl} alt={`${i + 1}쪽`} />
                  ) : (
                    <span className="upload__thumb-file">
                      <Icon name="file" size={24} />
                      <span className="t-caption">{i + 1}쪽 · PDF</span>
                    </span>
                  )}
                  <button
                    type="button"
                    className="upload__remove"
                    aria-label={`${i + 1}쪽 삭제`}
                    disabled={submitting}
                    onClick={() => removePage(p.id)}
                  >
                    <Icon name="x" size={14} strokeWidth={2} />
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  className="upload__add"
                  disabled={submitting}
                  onClick={() => fileRef.current?.click()}
                >
                  <Icon name="plus" size={24} strokeWidth={2} />
                  <span className="t-caption">추가</span>
                </button>
              </li>
            </ol>
          </section>
        )}

        <fieldset className="upload__consent" disabled={submitting}>
          <legend className="sr-only">개인정보 동의</legend>
          <label className="upload__consent-row upload__consent-all">
            <Checkbox
              checked={allAgreed}
              aria-haspopup="dialog"
              onChange={(e) => {
                if (e.target.checked)
                  setTermsQueue(consentItems.filter((c) => !consent[c.key]).map((c) => c.key))
                else setConsent({})
              }}
            />
            <span className="t-title-2">모두 동의하기</span>
          </label>
          <hr />
          {consentItems.map((c) => (
            <div key={c.key} className="upload__consent-row">
              <label className="upload__consent-label">
                <Checkbox
                  checked={Boolean(consent[c.key])}
                  aria-haspopup="dialog"
                  onChange={(e) => {
                    // 체크는 약관 확인 후에만, 해제는 바로
                    if (e.target.checked) setTermsQueue([c.key])
                    else setConsent((v) => ({ ...v, [c.key]: undefined }))
                  }}
                />
                <span className="upload__consent-text">
                  <span className="t-body-2">{c.title}</span>
                  <span className="t-body-3 upload__muted">{c.sub}</span>
                </span>
              </label>
              <button
                type="button"
                className="upload__terms"
                aria-label={`${c.title} 내용 보기`}
                onClick={() => setTermsQueue([c.key])}
              >
                <Icon name="chevronRight" size={20} strokeWidth={2} />
              </button>
            </div>
          ))}
        </fieldset>
      </div>

      {submitError && (
        <p className="upload__error t-body-2" role="alert">
          <Icon name="warn" size={18} strokeWidth={2} />
          {submitError}
        </p>
      )}
      <BottomCTA info={info} disabled={!ready || submitting} busy={submitting} onClick={submit}>
        {submitting ? '올리는 중…' : '분석 시작하기'}
      </BottomCTA>
      <TermsSheet
        accessToken={accessToken}
        onLoginRequired={onLoginRequired}
        type={termsKey ? termsOf[termsKey] : null}
        onClose={() => setTermsQueue([])}
        agreeLabel="확인"
        onAgree={(doc) => {
          if (termsKey && doc.documentType !== termsOf[termsKey]) return
          if (termsKey) setConsent((v) => ({ ...v, [termsKey]: doc.id }))
          setTermsQueue((q) => q.slice(1))
        }}
      />
    </div>
  )
}
