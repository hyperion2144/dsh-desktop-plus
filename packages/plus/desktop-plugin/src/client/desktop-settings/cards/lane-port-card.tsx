// 「Lane 端口」卡：默认 profile 的页面口（只展示）与 lane 口（远程访问的入口，可改、重启生效）。
// 页面口与上游口是壳/宿主随机分配的内部口：不展示、不可编辑；lane 口保存的是期望值，
// 重启后由宿主的 remote-access 插件按新口起 lane。多 profile 已移除：壳侧只报默认 profile 一行。
import React, { useEffect, useState } from 'react'
import { PortCell, SectionBox } from '../chrome.tsx'
import { DANGER_NOTE_STYLE, LABEL_STYLE, NOTE_STYLE, ROW_STYLE } from '../styles.ts'
import { invoke, nsSave } from '../rpc.ts'
import type { ProfilePortRow } from '../types.ts'
import { usePlusT } from '../../i18n/provider.tsx'

const VALUE_STYLE: React.CSSProperties = { flex: 1, fontSize: 13, opacity: 0.85 }
const STATE_STYLE: React.CSSProperties = { fontSize: 12, whiteSpace: 'nowrap' }

export function LanePortCard(): React.ReactElement {
  const t = usePlusT()
  const [row, setRow] = useState<ProfilePortRow | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [laneInput, setLaneInput] = useState('')
  const [note, setNote] = useState<string | null>(null)

  // 端口：mount 拉一次；壳侧给的是默认 profile 的真值。
  useEffect(() => {
    let cancelled = false
    invoke<ProfilePortRow[]>('list_profile_ports')
      .then((rows) => { if (!cancelled) { setRow(rows[0] ?? null); setLoadError(null) } })
      .catch((err) => { if (!cancelled) setLoadError(String(err)) })
    return () => { cancelled = true }
  }, [])

  const parsePortInput = (raw: string): number | null => {
    const v = Number(raw.trim())
    return raw.trim() !== '' && Number.isSafeInteger(v) && v > 0 && v < 65536 ? v : null
  }

  // lane 口覆盖是嵌套对象（profile_lane_ports）：读现值 → 合并 → 整对象保存（设置存储是浅合并）。
  const saveLanePort = (): void => {
    if (row === null) return
    const value = parsePortInput(laneInput)
    if (value === null) { setNote(t('端口必须是 1-65535 的整数')); return }
    const patch = (async (): Promise<Record<string, unknown>> => {
      const current = await invoke<{ settings?: Record<string, unknown> }>('get_desktop_settings_data')
      const saved = current.settings?.['profile_lane_ports']
      const merged = typeof saved === 'object' && saved !== null ? { ...(saved as Record<string, unknown>) } : {}
      merged[row.profile] = value
      return { profile_lane_ports: merged }
    })()
    void patch
      .then((p) => nsSave(p))
      .then(() => setNote(t('Lane 端口已改为 {value}；重启后生效。', { value })))
      .catch((err) => setNote(t('保存失败：{message}', { message: String(err) })))
  }
  return (
    <SectionBox title={t('Lane 端口')}>
      {loadError !== null ? (
        <div style={DANGER_NOTE_STYLE}>{t('端口表加载失败：')}{loadError}</div>
      ) : row === null ? (
        <div style={NOTE_STYLE}>{t('加载中…')}</div>
      ) : (
        <>
          <div style={ROW_STYLE}>
            <span style={LABEL_STYLE}>{t('页面端口')}</span>
            <span style={VALUE_STYLE}>{row.page_port === null ? '—' : String(row.page_port)}</span>
            <span style={{ ...STATE_STYLE, color: row.running ? 'var(--dsh-alias-state-success-primary,#2fbf71)' : 'var(--dsw-alias-label-secondary,#9aa4b2)' }}>
              {row.running ? `● ${t('运行中')}` : t('未运行')}
            </span>
          </div>
          <div style={ROW_STYLE}>
            <span style={LABEL_STYLE}>{t('Lane 端口')}</span>
            <PortCell
              testId="profile-lane-port"
              placeholder={String(row.lane_port)}
              value={laneInput}
              onChange={setLaneInput}
              onEnter={saveLanePort}
              onSave={saveLanePort}
            />
          </div>
        </>
      )}
      {note !== null && <div style={NOTE_STYLE}>{note}</div>}
      <div style={NOTE_STYLE}>
        {t('页面口由系统随机分配（内部口，不可改）；lane 口是远程访问的入口，改动保存后重启生效。')}
      </div>
    </SectionBox>
  )
}
