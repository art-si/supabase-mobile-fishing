import test from 'node:test'
import assert from 'node:assert/strict'
import { createLiveUpdates } from '../src/utils/content/live-updates'

const wait = () => new Promise((resolve) => setTimeout(resolve, 160))
test('one account-scoped connection, coalescing, visibility, unsubscribe and late-event isolation', async () => {
  const connections: {
    user: string
    current: () => boolean
    notify: () => void
    closed: boolean
  }[] = []
  const service = createLiveUpdates((user, current, notify) => {
    const connection = { user, current, notify, closed: false }
    connections.push(connection)
    return () => {
      connection.closed = true
    }
  })
  let a = 0,
    b = 0
  service.setIdentity({ userId: 'alice', scope: 1 })
  const stopA = service.subscribe(() => a++)
  assert.equal(connections.length, 0)
  service.setForeground(true)
  const stopB = service.subscribe(() => b++)
  assert.equal(connections.length, 1)
  connections[0].notify()
  connections[0].notify()
  await wait()
  assert.deepEqual([a, b], [1, 1])
  service.setIdentity({ userId: 'bob', scope: 2 })
  assert.equal(connections[0].closed, true)
  assert.equal(connections[0].current(), false)
  connections[0].notify()
  await wait()
  assert.deepEqual([a, b], [1, 1])
  connections[1].notify()
  service.setForeground(false)
  await wait()
  assert.deepEqual([a, b], [1, 1])
  assert.equal(connections[1].closed, true)
  service.setForeground(true)
  assert.equal(connections.length, 3)
  stopA()
  connections[2].notify()
  await wait()
  assert.deepEqual([a, b], [1, 2])
  stopB()
  assert.equal(connections[2].closed, true)
  const stop = service.subscribe(() => {})
  service.setIdentity(null)
  assert.equal(connections[3].current(), false)
  stop()
})
test('same-account token rotation replaces the connection without leaking stale callbacks', () => {
  const live: (() => boolean)[] = []
  let closed = 0
  const service = createLiveUpdates((_user, current) => {
    live.push(current)
    return () => {
      closed++
    }
  })
  service.setForeground(true)
  service.setIdentity({ userId: 'alice', scope: 1 })
  const stop = service.subscribe(() => {})
  service.setIdentity({ userId: 'alice', scope: 1 })
  assert.equal(live.length, 1)
  service.setIdentity({ userId: 'alice', scope: 1 }, true)
  assert.equal(closed, 1)
  assert.equal(live[0](), false)
  assert.equal(live[1](), true)
  stop()
})
