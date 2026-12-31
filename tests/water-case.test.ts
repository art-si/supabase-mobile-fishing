import assert from 'node:assert/strict'
import test from 'node:test'
import {
  waterCaseAttempt,
  waterCaseSource,
  waterCaseSummaryError,
  type WaterCase
} from '../src/utils/reports/water-case'
import type { WaterReport } from '../src/utils/reports/water-report'

const report: WaterReport = {
  id: 'private-record',
  status: 'saved',
  category: 'net',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  location_label: '未公开的具体地点',
  description: '仅本人可见的详细材料',
  longitude: 120,
  latitude: 30,
  crs: 'GCJ-02',
  observed_at: '2026-12-19T01:00:00Z',
  created_at: '2026-12-19T03:00:00Z',
  media: [{ id: 'private-photo', path: 'private/path', width: 64, height: 64 }]
}
const preview = waterCaseSource(report)
const summary = '岸边发现疑似违规渔网'

test('platform previews exclude precise location, original text and media', () => {
  const { id, category, province, city, district, observed_at } = report
  assert.deepEqual(preview, { id, revision: 1, category, province, city, district, observed_at })
  const request = waterCaseAttempt(preview, null, '  ' + summary + ' ')
  assert.equal(request.action, 'submit')
  assert.deepEqual(request.payload, {
    report_id: id,
    revision: 1,
    summary,
    request_id: request.payload.request_id
  })
  assert.equal(waterCaseAttempt(preview, null, summary, request), request)
  assert.notEqual(
    waterCaseAttempt(preview, null, summary + '。', request).payload.request_id,
    request.payload.request_id
  )
  assert.notEqual(
    waterCaseAttempt({ ...preview, revision: 2 }, null, summary, request).payload.request_id,
    request.payload.request_id
  )
})

test('withdraw uses the case revision and never forwards a private record id or draft', () => {
  const current: WaterCase = {
    ...preview,
    id: 'platform-case',
    revision: 3,
    summary,
    status: 'pending',
    created_at: report.created_at,
    resolution: '',
    resolved_at: null
  }
  const request = waterCaseAttempt(preview, current, 'unrelated draft')
  assert.equal(request.action, 'withdraw')
  assert.deepEqual(request.payload, {
    id: current.id,
    revision: 3,
    request_id: request.payload.request_id
  })
  assert.equal(waterCaseAttempt(preview, current, '', request), request)
  assert.notEqual(
    waterCaseAttempt(preview, null, summary, request).payload.request_id,
    request.payload.request_id
  )
})

test('a shared summary is required and uses the service limit after trimming', () => {
  assert.ok(waterCaseSummaryError('     '))
  assert.ok(waterCaseSummaryError(' 123🐟 '))
  assert.equal(waterCaseSummaryError(' 1234🐟 '), '')
  assert.equal(waterCaseSummaryError('鱼'.repeat(500)), '')
  assert.ok(waterCaseSummaryError('鱼'.repeat(501)))
})
