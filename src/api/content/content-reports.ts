import type { Payload } from '@/utils/shared/models'
import type { ContentReportReview } from '@/utils/content/content-reports'
import { sessionRequest, sessionScope, assertSession } from '../account/session'
import { resolvePhotos } from './media'

export async function contentReports<T>(action: string, payload: Payload = {}): Promise<T> {
  const scope = sessionScope.value
  const data = await sessionRequest<T>('/rest/v1/rpc/fishing_reports', {
    method: 'POST',
    data: { action, payload }
  })
  if (action === 'item') {
    const content = (data as ContentReportReview).content
    if (content) await resolvePhotos([content])
  }
  assertSession(scope)
  return data
}
