import { useCallback, useEffect, useRef, useState } from 'react'
import { BottomSheet } from './BottomSheet'
import { Button } from './Button'
import { Checkbox } from './Checkbox'
import { ContractReview } from './ContractReview'
import './MaskingSheet.css'

export type MaskRequest = {
  files: readonly File[]
  finish: (result: File[] | null | 'reset') => void
}

export function MaskingSheet({ files, finish }: MaskRequest) {
  const [mode, setMode] = useState<'choose' | 'contract' | 'registry'>(
    files[0]?.type === 'application/pdf' ? 'choose' : 'contract',
  )
  const close = useCallback(() => finish(null), [finish])
  if (mode === 'contract') return <ContractReview files={files} finish={finish} />
  if (mode === 'registry') return <RegistryReview file={files[0]!} finish={finish} />
  return (
    <BottomSheet open title="개인정보 가리기" onClose={close}>
      <p className="masking__hint t-body-2">어떤 문서를 선택했나요?</p>
      <div className="masking__choices">
        <Button block size="xl" onClick={() => setMode('contract')}>
          임대차계약서 가리기
        </Button>
        <p className="t-body-3">
          스캔본도 가능해요. 각 쪽에서 개인정보를 찾아 가린 뒤 직접 수정할 수 있어요.
        </p>
        <Button block size="xl" variant="secondary" onClick={() => setMode('registry')}>
          등기부 항목 확인하기
        </Button>
        <p className="t-body-3">
          글자를 선택할 수 있는 등기부에서 필요한 항목만 새 PDF로 저장해요. 계약서 분석에는 보내지
          않아요.
        </p>
      </div>
    </BottomSheet>
  )
}

// 등기부는 임대차계약서 등록이나 재촬영 요청에 넣지 않는다.
// onCopy 가 있으면(체크리스트 08-3) 만든 사본을 내려받게 하지 않고 넘겨준다.
export function RegistryReview({
  file,
  finish,
  onCopy,
}: {
  file: File
  finish: (result: null | 'reset') => void
  onCopy?: (copy: File) => void
}) {
  const [pages, setPages] = useState<string[][]>()
  const [index, setIndex] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [copy, setCopy] = useState<{ url: string; name: string }>()
  const close = useCallback(() => finish(copy ? 'reset' : null), [copy, finish])
  const deliver = useRef(onCopy)
  useEffect(() => {
    deliver.current = onCopy
  })
  const last = index + 1 === pages?.length

  useEffect(() => {
    if (!busy || !pages) return
    let cancelled = false
    let url: string | undefined
    import('../masking/pdf')
      .then(({ writeRegistry }) => writeRegistry(pages))
      .then((result) => {
        if (cancelled) return
        if (deliver.current) return deliver.current(result)
        url = URL.createObjectURL(result)
        setCopy({ url, name: result.name })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [busy, pages])

  useEffect(() => {
    let cancelled = false
    import('../masking/pdf')
      .then(async ({ readRegistry }) => {
        if (cancelled) return
        const result = await readRegistry(file)
        if (!cancelled) setPages(result)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [file])

  function next() {
    if (!confirmed || busy || !pages) return
    if (!last) {
      setConfirmed(false)
      setIndex(index + 1)
      return
    }
    setBusy(true)
  }

  return (
    <BottomSheet
      key={index}
      open
      title="개인정보 가리기"
      onClose={close}
      footer={
        failed ? (
          <Button size="xl" block onClick={() => finish('reset')}>
            파일 다시 선택하기
          </Button>
        ) : copy ? (
          <Button size="xl" block onClick={close}>
            계약서 선택으로 돌아가기
          </Button>
        ) : (
          pages && (
            <>
              <label className="masking__confirm t-label-m">
                <Checkbox
                  checked={confirmed}
                  disabled={busy}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                개인정보가 없는지 확인했어요
              </label>
              <Button size="xl" block disabled={!confirmed || busy} onClick={next}>
                {busy ? '파일 만드는 중…' : last ? '등기부 사본 만들기' : '다음 쪽 확인하기'}
              </Button>
            </>
          )
        )
      }
    >
      {failed ? (
        <p className="t-body-2" role="alert">
          등기 내용을 확인할 수 없어요. 글자를 선택할 수 있는 20쪽 이내의 등기부 PDF로 다시 시도해
          주세요.
        </p>
      ) : copy ? (
        <>
          <p className="t-body-2 masking__hint">
            확인한 등기 항목만 담았어요. 서버에는 전송하지 않아요.
          </p>
          <a className="btn btn--block btn--secondary btn--xl" href={copy.url} download={copy.name}>
            가린 등기부 PDF 저장
          </a>
        </>
      ) : !pages ? (
        <p className="t-body-2" role="status">
          이 기기에서 등기부를 읽고 있어요.
        </p>
      ) : (
        <>
          <p className="t-label-m" role="status">
            {index + 1} / {pages.length}쪽
          </p>
          <p className="t-body-2 masking__hint">
            이미지 속 글자는 새 PDF에 담기지 않아요. 아래 항목을 원본과 비교해 권리, 날짜, 금액이
            빠졌거나 다르면 닫아 주세요.
          </p>
          <div className="t-body-2 masking__preview">
            {pages[index]?.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        </>
      )}
    </BottomSheet>
  )
}
