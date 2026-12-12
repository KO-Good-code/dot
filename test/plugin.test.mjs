import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, reminderSpec, listSessionReminders } from '../src/index.mjs'

test('uses native DSH host scheduling at absolute time, only for this session', () => {
  const r = reminderSpec({ at: '2026-12-13T09:00:00+08:00', text: '查报告\n带引号 "示例"' }, 'mine', Date.parse('2026-12-13T00:00:00Z'))
  assert.deepEqual(r.timing, { kind: 'at', at: '2026-12-13T01:00:00.000Z' })
  assert.deepEqual(r.target, { kind: 'session', sessionId: 'mine' })
  const [instructions, payload] = r.prompt.split('\n')
  assert.match(instructions, /不执行工具/u)
  assert.equal(JSON.parse(payload.slice('reminder_text='.length)), '查报告\n带引号 "示例"')
  assert.throws(() => reminderSpec({ at: '2026-01-01T00:00:00Z', text: '过去' }, 'mine', Date.parse('2026-02-01T00:00:00Z')), /将来/)
})

test('does not equate native delivery with completion and never lists other conversations', () => {
  const r = reminderSpec({ at: '2027-01-01T10:20:00Z', text: '整理发版说明' }, 'mine', 0)
  const entries = [{ ...r, id: 'a', status: 'active', scheduledAt: r.timing.at },
    { ...r, id: 'b', target: { kind: 'session', sessionId: 'someone-else' } },
    { ...r, id: 'c', title: '别的工具创建的', status: 'active' },
    { ...r, id: 'd', status: 'ended', scheduledAt: r.timing.at, lastDelivery: { deliveredAt: r.timing.at } }]
  assert.deepEqual(listSessionReminders(entries, 'mine').map(x => [x.id, x.state]), [['a', '等待投递'], ['d', '已投递，不代表已执行']])
})

test('registers 12 typed tools and rejects standalone access', async () => {
  const registered = new Map()
  apply({ tools: { register(tool) { registered.set(tool.name, tool) } }, inject() {} })
  assert.equal(registered.size, 12)
  assert.equal([...registered].every(([name]) => name.startsWith('dot_')), true)
  const output = await registered.get('dot_recall').execute({}, { signal: new AbortController().signal })
  assert.equal(JSON.parse(output).ok, false)
  assert.match(JSON.parse(output).message, /主会话/u)
})
