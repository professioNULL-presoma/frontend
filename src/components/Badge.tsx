import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import './Badge.css'

/**
 * warning·caution·safe: 위험도와 상태가 같이 쓰는 의미 색 (빨강·주황·초록)
 * neutral: 아직 시작 전, progress: 시스템이 처리 중 (분석 상태 전용)
 */
export type Tone = 'warning' | 'caution' | 'safe' | 'neutral' | 'progress'

const toneIcon: Record<Tone, IconName> = {
  warning: 'warn',
  caution: 'info',
  safe: 'check',
  neutral: 'clock',
  progress: 'loader',
}

type Props = {
  tone: Tone
  children: ReactNode
  /** 톤 기본 아이콘 대신 쓸 아이콘 (예: 다시 찍기 → camera) */
  icon?: IconName
}

/** toss.md badge: 22px 높이, 6px radius, washed 배경 + 아이콘(색만으로 구분하지 않음). */
export function Badge({ tone, children, icon }: Props) {
  return (
    <span className={`badge badge--${tone} t-label-s`}>
      <Icon name={icon ?? toneIcon[tone]} size={12} strokeWidth={2.5} />
      {children}
    </span>
  )
}
