import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicMapRead } from '../scripts/live-h5.mjs'
import { confirmedProjectUrl } from '../scripts/project.mjs'

const rpc = confirmedProjectUrl + '/rest/v1/rpc/'

test('the public map check accepts only its configured reads and their preflight', () => {
  assert.ok(isPublicMapRead(rpc + 'fishing_map_spots', 'OPTIONS'))
  assert.ok(isPublicMapRead(rpc + 'fishing_map_spots', 'POST'))
  assert.ok(isPublicMapRead(rpc + 'fishing_dictionaries', 'POST'))
  assert.ok(isPublicMapRead(rpc + 'fishing_zones_read', 'POST', 'nearby'))
  assert.ok(isPublicMapRead(rpc + 'fishing_zone_feedback', 'POST', 'state'))
})

test('public map checks do not authorize a ballot, a private query or a different project', () => {
  assert.ok(!isPublicMapRead(rpc + 'fishing_zone_feedback', 'POST', 'vote'))
  assert.ok(!isPublicMapRead(rpc + 'fishing_zone_feedback', 'POST'))
  assert.ok(!isPublicMapRead(rpc + 'fishing_zones_read', 'POST', 'mine'))
  assert.ok(!isPublicMapRead(rpc + 'fishing_zones_write', 'POST'))
  assert.ok(!isPublicMapRead(rpc + 'fishing_zones_write', 'OPTIONS'))
  assert.ok(!isPublicMapRead(rpc + 'fishing_map_spots', 'DELETE'))
  assert.ok(!isPublicMapRead('/rest/v1/rpc/fishing_map_spots', 'POST'))
})
