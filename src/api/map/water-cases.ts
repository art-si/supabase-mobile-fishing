import type { WaterCase, WaterCaseMutation } from '@/utils/reports/water-case'
import { sessionRequest } from '../account/session'

type WaterCaseRequest = WaterCaseMutation | { action: 'mine'; payload: { report_id: string } }

export async function waterCases(data: WaterCaseRequest) {
  const result = await sessionRequest<{ case: WaterCase | null }>(
    '/rest/v1/rpc/fishing_water_cases',
    {
      method: 'POST',
      data
    }
  )
  if (result?.case === undefined) throw new Error('操作未完成，请稍后重试')
  return result.case
}
