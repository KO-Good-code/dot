import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, fchmodSync, lstatSync, mkdirSync, openSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const cap = 500
export class InputError extends Error {}
export const states = ['open', 'in_progress', 'done', 'cancelled']

export function text(value, max, label) {
  if (typeof value !== 'string') throw new InputError(label + '必须是文字。')
  const trimmed = value.trim()
  if (!trimmed || [...trimmed].length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(trimmed)) {
    throw new InputError(label + '不能为空、超长或包含控制字符（上限 ' + max + ' 字）。')
  }
  return trimmed
}

export function privateText(value, max, label) {
  const normalized = text(value, max, label)
  // A limited backstop, not a complete secret detector. Do not intentionally pass secrets.
  if (/(?:-----BEGIN [^\n]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{12,}|xox[baprs]-[\w-]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16})\b|(?:authorization\s*:\s*bearer|(?:api[_ -]?key|password|secret|(?:access[_ -]?)?token|密码|密钥|口令|验证码)\s*(?:[:：=]|是|为|\s))\s*\S+)/iu.test(normalized)) {
    throw new InputError('检测到疑似凭据。请删除凭据后再保存。')
  }
  return normalized
}

export function isoInstant(input) {
  const date = text(input, 35, '时间')
  // Explicit UTC/UTC offset only, rejecting impossible calendar dates and silent timezone defaults.
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/.exec(date)
  if (!m) throw new InputError('请使用带时区的 ISO 时间，例如 2026-12-13T09:00:00+08:00。')
  const [, y, mo, d, h, min, sec = '00', zone] = m
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)))
  if (+y < 1970 || day.getUTCFullYear() !== +y || day.getUTCMonth() + 1 !== +mo ||
      day.getUTCDate() !== +d || +h > 23 || +min > 59 || +sec > 59 ||
      (zone !== 'Z' && (+zone.slice(1, 3) > 14 || +zone.slice(4) > 59 ||
      (+zone.slice(1, 3) === 14 && +zone.slice(4) !== 0)))) {
    throw new InputError('不是有效的日期或时区。')
  }
  const parsed = new Date(date)
  if (!Number.isFinite(parsed.getTime())) throw new InputError('时间无效。')
  return parsed.toISOString()
}

function idValue(value) {
  if (typeof value !== 'string' || !ID.test(value)) throw new InputError('请提供查询结果中的完整 ID。')
  return value
}
function page(limit) {
  if (limit === undefined) return 8
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new InputError('条数必须是 1 至 20 的整数。')
  return limit
}
const kindValue = (kind) => {
  if (kind !== 'memory' && kind !== 'task') throw new InputError('未知的记录类型。')
  return kind
}
const statusValue = (status) => {
  if (!states.includes(status)) throw new InputError('不支持这个待办状态。')
  return status
}
const SQL = `
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('memory','task')),
  title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, due_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS items_kind_updated ON items(kind, updated_at DESC);
`
function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir)
  if (stat.uid !== process.getuid?.() || !stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) {
    throw new InputError('dot 数据目录须为当前用户独享的本地目录（权限 0700）。')
  }
}
export function workspaceKey(cwd) {
  if (typeof cwd !== 'string' || !isAbsolute(cwd)) throw new InputError('此 DSH 会话没有工作区。请先选择本地文件夹。')
  const workspace = realpathSync(cwd)
  if (!statSync(workspace).isDirectory()) throw new InputError('此 DSH 工作区不是目录。')
  return createHash('sha256').update(workspace).digest('hex')
}

export class DotStore {
  constructor(cwd, root = join(homedir(), '.dsh-dot')) {
    const key = workspaceKey(cwd)
    privateDir(root)
    const slot = join(root, key)
    privateDir(slot)
    this.file = join(slot, 'assistant.sqlite')
    const fd = openSync(this.file, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600)
    try {
      const info = lstatSync(this.file)
      if (!info.isFile() || info.nlink !== 1 || info.uid !== process.getuid?.()) throw new InputError('dot 数据文件须为普通文件。')
      if (process.platform !== 'win32') fchmodSync(fd, 0o600)
    } finally { closeSync(fd) }
  }

  withDb(fn) {
    const db = new DatabaseSync(this.file)
    try {
      db.exec('PRAGMA busy_timeout=2000; PRAGMA secure_delete=ON;')
      const { user_version } = db.prepare('PRAGMA user_version').get()
      if (user_version > 2) throw new InputError('数据来自更新的 dot 版本。请升级插件。')
      if (user_version < 2) {
        db.exec('BEGIN IMMEDIATE')
        try {
          if (!user_version) db.exec(SQL)
          // Validate the preview table before permanently advancing its version.
          db.prepare('SELECT id,kind,title,body,status,due_at,created_at,updated_at FROM items LIMIT 0').all()
          db.exec(`CREATE TABLE IF NOT EXISTS digests (
            session TEXT PRIMARY KEY, schedule TEXT NOT NULL, receipt TEXT, counts TEXT
          ) STRICT; PRAGMA user_version=2; COMMIT;`)
        } catch (error) { db.exec('ROLLBACK'); throw error }
      }
      return fn(db)
    } finally { db.close() }
  }

  add(kind, input) {
    kindValue(kind)
    const title = privateText(input.title, 100, '标题')
    const body = input.body === undefined ? '' : privateText(input.body, kind === 'memory' ? 1200 : 600, '内容')
    const dueAt = kind === 'task' && input.dueAt !== undefined ? isoInstant(input.dueAt) : null
    const now = new Date().toISOString()
    const id = randomUUID()
    return this.withDb(db => {
      // Atomic bounded insert, including across two DSH Host processes.
      const { changes } = db.prepare(`
        INSERT INTO items (id,kind,title,body,status,due_at,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM items WHERE kind=?) < ?
      `).run(id, kind, title, body, kind === 'task' ? 'open' : 'saved', dueAt, now, now, kind, cap)
      if (!changes) throw new InputError('当前工作区的记录已满，请先删除不再需要的记录。')
      return { id, kind, title, status: kind === 'task' ? 'open' : 'saved', dueAt }
    })
  }

  list(kind, input = {}) {
    kindValue(kind)
    const q = input.query === undefined ? '' : text(input.query, 80, '关键词')
    const terms = q.toLocaleLowerCase().split(/\s+/u).filter(Boolean).slice(0, 8)
    const rawLimit = page(input.limit)
    const offset = input.offset === undefined ? 0 : input.offset
    if (!Number.isInteger(offset) || offset < 0 || offset > cap) throw new InputError('起始位置应为 0 到 500 的整数。')
    const status = input.status === undefined ? null : statusValue(input.status)
    const matches = terms.map(() => 'instr(lower(title || char(10) || body), ?) > 0')
    const where = ['kind=?', ...matches]
    if (status !== null) where.push('status=?')
    if (kind === 'task' && status === null && input.includeClosed !== true) where.push("status IN ('open','in_progress')")
    const values = [kind, ...terms, ...(status === null ? [] : [status]), rawLimit + 1, offset]
    const rows = this.withDb(db => db.prepare(`
      SELECT id,title,body AS text,status,due_at AS dueAt,updated_at AS updatedAt
      FROM items WHERE ${where.join(' AND ')}
      ORDER BY ${kind === 'task' ? 'due_at IS NULL, due_at ASC,' : ''} updated_at DESC, id ASC LIMIT ? OFFSET ?
    `).all(...values))
    return { items: rows.slice(0, rawLimit), hasMore: rows.length > rawLimit }
  }

  edit(kind, id, fields) {
    kindValue(kind); idValue(id)
    const pairs = []
    if (fields.title !== undefined) pairs.push(['title', privateText(fields.title, 100, '标题')])
    if (fields.body !== undefined) pairs.push(['body', kind === 'task' && fields.body === '' ? '' :
      privateText(fields.body, kind === 'task' ? 600 : 1200, '内容')])
    if (kind === 'task') {
      if (fields.status !== undefined) pairs.push(['status', statusValue(fields.status)])
      if (fields.dueAt !== undefined) pairs.push(['due_at', fields.dueAt === '' ? null : isoInstant(fields.dueAt)])
    }
    if (!pairs.length) throw new InputError('请指定要修改的字段。')
    pairs.push(['updated_at', new Date().toISOString()])
    // Identifiers come exclusively from the fixed list above.
    const row = this.withDb(db => db.prepare(
      'UPDATE items SET ' + pairs.map(([key]) => key + '=?').join(',') +
      ' WHERE kind=? AND id=? RETURNING id,title,status,body AS text,due_at AS dueAt'
    ).get(...pairs.map(([,v]) => v), kind, id))
    if (!row) throw new InputError('当前工作区没有这条记录，请刷新。')
    return { found: true, item: row }
  }

  exportKind(kind) {
    kindValue(kind)
    return this.withDb(db => db.prepare(
      'SELECT id,title,body AS text,status,due_at AS dueAt,created_at AS createdAt,updated_at AS updatedAt FROM items WHERE kind=? ORDER BY created_at,id LIMIT ?'
    ).all(kind, cap))
  }

  clear(kind, confirmation) {
    kindValue(kind)
    if (confirmation !== '清空' + (kind === 'memory' ? '记忆' : '待办')) throw new InputError('确认文字不匹配，未清理。')
    return this.withDb(db => ({ removed: db.prepare('DELETE FROM items WHERE kind=?').run(kind).changes }))
  }

  subscription(session) {
    return this.withDb(db => db.prepare('SELECT * FROM digests WHERE session=?').get(session))
  }

  subscribe(session, schedule) {
    this.withDb(db => db.prepare('INSERT INTO digests(session,schedule) VALUES(?,?)').run(session,schedule))
  }

  unsubscribe(session, schedule) {
    this.withDb(db => db.prepare('DELETE FROM digests WHERE session=? AND schedule=?').run(session,schedule))
  }

  digest(session, schedule, receipt) {
    // One aggregate per native receipt. Never expose task bodies or memory text.
    return this.withDb(db => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const consent = db.prepare('SELECT * FROM digests WHERE session=? AND schedule=?').get(session,schedule)
        if (!consent || !receipt || consent.receipt >= receipt) return consent?.counts ? JSON.parse(consent.counts) : null
        const now = Date.now()
        const counts = db.prepare(`SELECT
          count(*) FILTER (WHERE status IN ('open','in_progress')) AS pending,
          count(*) FILTER (WHERE status IN ('open','in_progress') AND due_at < ?) AS overdue,
          count(*) FILTER (WHERE status='done' AND updated_at >= ?) AS doneUpdated
          FROM items WHERE kind='task'`).get(new Date(now).toISOString(), new Date(now-7*86400000).toISOString())
        const result = { ...counts, generatedAt: new Date(now).toISOString(), deliveredAt: receipt }
        db.prepare('UPDATE digests SET receipt=?,counts=? WHERE session=? AND schedule=?')
          .run(receipt, JSON.stringify(result), session, schedule)
        return result
      } finally { db.exec('COMMIT') }
    })
  }

  taskUpdate(id, status) {
    idValue(id); statusValue(status)
    return this.withDb(db => {
      const updated = db.prepare("UPDATE items SET status=?,updated_at=? WHERE kind='task' AND id=?")
        .run(status, new Date().toISOString(), id)
      return { found: updated.changes > 0, id, status }
    })
  }

  remove(kind, id) {
    kindValue(kind); idValue(id)
    return this.withDb(db => {
      const result = db.prepare('DELETE FROM items WHERE kind=? AND id=?').run(kind, id)
      return { removed: result.changes > 0, id }
    })
  }
}
