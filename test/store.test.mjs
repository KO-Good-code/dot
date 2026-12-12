import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DotStore, isoInstant, workspaceKey } from '../src/store.mjs'

function fixture(t) {
  const scratch = mkdtempSync(join(tmpdir(), 'dot-test-'))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  const first = join(scratch, 'first')
  const second = join(scratch, 'second')
  const root = join(scratch, 'data')
  mkdirSync(first); mkdirSync(second)
  return { scratch, first, second, root }
}

test('persists notes across instances and isolates workspaces', t => {
  const { first, second, root } = fixture(t)
  const one = new DotStore(first, root)
  const row = one.add('memory', { title: '发布节奏', body: '每周三发布 Beta' })
  const reopened = new DotStore(first, root)
  assert.equal(reopened.list('memory', { query: '发布 beta' }).items[0].id, row.id)
  assert.deepEqual(new DotStore(second, root).list('memory').items, [])
  assert.equal(reopened.remove('memory', row.id).removed, true)
  assert.equal(one.list('memory').items.length, 0)
})

test('aliases of one physical workspace share its records; missing cwd is not broadened', t => {
  const { scratch, first } = fixture(t)
  const link = join(scratch, 'alias')
  symlinkSync(first, link, 'dir')
  assert.equal(workspaceKey(link), workspaceKey(first))
  assert.throws(() => workspaceKey(undefined), /没有工作区/)
  assert.throws(() => workspaceKey('.'), /没有工作区/)
})

test('task status changes, due dates sort, and wrong-kind deletion fails safely', t => {
  const { first, root } = fixture(t)
  const s = new DotStore(first, root)
  const later = s.add('task', { title: '后续', dueAt: '2027-01-03T20:00:00+08:00' })
  const sooner = s.add('task', { title: '补丁', dueAt: '2027-01-02T20:00:00+08:00' })
  assert.equal(s.list('task', { limit: 1 }).hasMore, true)
  assert.equal(s.list('task').items[0].id, sooner.id)
  assert.equal(s.remove('memory', later.id).removed, false)
  assert.equal(s.taskUpdate(sooner.id, 'done').found, true)
  assert.deepEqual(s.list('task').items.map(x => x.id), [later.id])
  assert.equal(s.list('task', { includeClosed: true }).items.length, 2)
  assert.equal(s.list('task', { status: 'done' }).items[0].id, sooner.id)
  assert.deepEqual(s.remove('task', sooner.id), { removed: true, id: sooner.id })
})

test('query is literal and bounded; input blocks common secrets and malformed values', t => {
  const { first, root } = fixture(t)
  const s = new DotStore(first, root)
  const row = s.add('memory', { title: 'literal 100% query', body: 'fact' })
  s.add('memory', { title: 'other' })
  assert.equal(s.list('memory', { query: '%' }).items[0].id, row.id)
  assert.equal(s.list('memory', { query: "' OR 1=1" }).items.length, 0)
  assert.throws(() => s.list('memory', { limit: 0 }), /条数/)
  assert.throws(() => s.add('memory', { title: 'api_key: sk-12345678901234567890' }), /凭据/)
  assert.throws(() => s.add('task', { title: ' '.repeat(10) }), /不能为空/)
  assert.throws(() => s.remove('task', 'not-an-id'), /完整 ID/)
})

test('requires valid explicit date and timezone', () => {
  assert.equal(isoInstant('2028-02-29T09:12+08:00'), '2028-02-29T01:12:00.000Z')
  for (const value of ['2027-02-29T09:00:00Z', '2027-01-01T24:00:00Z',
    '2027-01-01T19:00:00', '2027-01-01T20:21:19+14:30', '2027-13-13T20:21Z']) {
    assert.throws(() => isoInstant(value))
  }
})

test('creates owner-only storage and rejects a future schema', t => {
  const { first, root } = fixture(t)
  const s = new DotStore(first, root)
  s.list('memory')
  assert.equal(lstatSync(s.file).mode & 0o777, 0o600)
  assert.equal(lstatSync(root).mode & 0o777, 0o700)
  const db = new DatabaseSync(s.file)
  db.exec('PRAGMA user_version=999')
  db.close()
  assert.throws(() => s.list('memory'), /更新的 dot 版本/)
})
