import { useState } from 'react'
import { TextField } from './TextField'
import { validateAddress, type AddressInput } from './addressInput'
import './AddressFields.css'

type Props = {
  value: AddressInput
  onChange: (next: AddressInput) => void
  /** 제출 시 아직 눌러보지 않은 필드의 오류도 표시한다. */
  showErrors?: boolean
}

export function AddressFields({ value, onChange, showErrors = false }: Props) {
  const [visited, setVisited] = useState<Partial<Record<keyof AddressInput, boolean>>>({})
  const { errors } = validateAddress(value)

  function field(key: keyof AddressInput) {
    return {
      name: key,
      value: value[key],
      autoComplete: 'off',
      error: showErrors || visited[key] ? errors[key] : undefined,
      onBlur: () => setVisited((previous) => ({ ...previous, [key]: true })),
      onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
        onChange({ ...value, [key]: event.target.value }),
    }
  }

  return (
    <fieldset className="address-fields">
      <legend className="sr-only">집 주소</legend>
      <TextField
        {...field('base')}
        required
        label="기본 주소"
        placeholder="예) 부산시 동래구 예시로 12"
        hint="아파트는 101동 301호처럼 나눠 적고, 동이 없는 집은 호수만 적어 주세요. 모르면 비워 두세요."
      />
      <div className="address-fields__detail">
        <TextField {...field('dong')} label="동 (선택)" placeholder="예) 101" />
        <TextField {...field('ho')} label="호 (선택)" inputMode="numeric" placeholder="예) 301" />
      </div>
    </fieldset>
  )
}
