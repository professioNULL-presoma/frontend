import { Icon } from '../components/Icon'
import { TabBar } from '../components/TabBar'
import { TopBar } from '../components/TopBar'
import './ConsultScreen.css'

type Props = {
  onHome: () => void
  onNew: () => void
}

/** 하단 탭 · 상담: 아직 준비 중인 서비스 자리 */
export function ConsultScreen({ onHome, onNew }: Props) {
  return (
    <div className="consult">
      <TopBar title="전문가 상담" />
      <div className="consult__body">
        <span className="consult__icon">
          <Icon name="chat" size={28} />
        </span>
        <p className="t-title-1">전문가 상담은 준비 중이에요</p>
        <p className="t-body-2 consult__muted">
          분석 결과를 보고 더 궁금한 점을
          <br />
          전문가에게 물어볼 수 있게 준비하고 있어요.
        </p>
      </div>
      <TabBar active="consult" onHome={onHome} onNew={onNew} onConsult={() => {}} />
    </div>
  )
}
