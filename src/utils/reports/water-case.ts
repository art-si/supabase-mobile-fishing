import type { WaterReport } from './water-report'
import { createId } from '../shared/rules'

// Only the server copies the preview fields from the saved revision.
export function waterCaseSource(report: WaterReport) {
  const { id, revision = 1, category, province, city, district, observed_at } = report
  return { id, revision, category, province, city, district, observed_at }
}

export type WaterCaseSource = ReturnType<typeof waterCaseSource>
export interface WaterCase extends WaterCaseSource {
  status: 'pending' | 'actioned' | 'dismissed'
  summary: string
  created_at: string
  resolution: string
  resolved_at: string | null
}

export const waterCaseStatus = { pending: '待处理', actioned: '已处理', dismissed: '不予处理' }

export function waterCaseSummaryError(value: string) {
  const size = Array.from(value.trim()).length
  return size < 5 || size > 500 ? '请填写 5 至 500 字的共享说明' : ''
}

export type WaterCaseMutation =
  | {
      action: 'submit'
      payload: { report_id: string; revision: number; summary: string; request_id: string }
    }
  | { action: 'withdraw'; payload: { id: string; revision: number; request_id: string } }

export function waterCaseAttempt(
  source: WaterCaseSource,
  current: WaterCase | null,
  text: string,
  previous?: WaterCaseMutation
): WaterCaseMutation {
  if (current) {
    const { id, revision } = current
    if (
      previous?.action === 'withdraw' &&
      previous.payload.id === id &&
      previous.payload.revision === revision
    )
      return previous
    return { action: 'withdraw', payload: { id, revision, request_id: createId() } }
  }
  const { id: report_id, revision } = source
  const summary = text.trim()
  if (
    previous?.action === 'submit' &&
    previous.payload.report_id === report_id &&
    previous.payload.revision === revision &&
    previous.payload.summary === summary
  )
    return previous
  return { action: 'submit', payload: { report_id, revision, summary, request_id: createId() } }
}
