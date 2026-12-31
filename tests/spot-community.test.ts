import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commentAnalysis } from '../supabase/functions/spot-discovery/spot-community'

test('analysis rejects unknown comments and invented excerpts', () => {
  const comments = [{ id: 'a', body: '甲乙丙丁' }, { id: 'b', body: '戊己庚辛' }]
  assert.deepEqual(commentAnalysis({ items: [
    { id: 'a', verdict: 'open', evidence: '乙丙' },
    { id: 'b', verdict: 'prohibited', evidence: '甲辛' },
    { id: 'b', verdict: 'other' },
    { id: 'z', verdict: 'unavailable', evidence: '乙' }
  ] }, comments), [{ id: 'a', verdict: 'open' }, { id: 'b', verdict: 'other' }])
})
