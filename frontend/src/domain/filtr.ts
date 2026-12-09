import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'filtr'
export const ENTITY = '拦截规则'
export const NAME = '拦截规则'
export const OPERATION_TERM = "启用规则"
export const FIELDS = ["规则名称", "匹配模式", "生效范围", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["规则名称", "匹配模式", "生效范围"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"启用规则": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_SCOPES = ['global', 'script', 'style', 'image', 'font', 'media', 'worker', 'navigation', 'document', 'fetch']

function bumpVersion(version: string): string {
  const match = /^v(\d+)$/.exec(version.trim())
  return match ? `v${Number(match[1]) + 1}` : 'v2'
}

export function createDefaults(): Record<string, string> {
  return { 范围版本: 'v1' }
}

/** 编辑规则：生效范围被更正时自动抬升范围版本，白名单核对快照随之失效。 */
export function applyUpdate(prev: EntryRow, next: EntryRow): { row?: EntryRow; issues?: string[] } {
  const issues: string[] = []
  const scope = String(next['生效范围'] ?? '').trim().toLowerCase()
  if (!VALID_SCOPES.includes(scope)) {
    issues.push(`生效范围应为${VALID_SCOPES.join(',')}之一`)
  }
  const docId = String(next['稿件标识'] ?? '').trim()
  if (!/^FILT-\d{4}$/.test(docId)) {
    issues.push('稿件标识格式应为FILT-XXXX')
  } else if (listRows(MODULE).some((row) => row['稿件标识'] === docId && Number(row.id) !== Number(prev.id))) {
    issues.push(`稿件标识 ${docId} 已被使用`)
  }
  if (issues.length) return { issues }
  const row: EntryRow = { ...next, 生效范围: scope }
  const prevScope = String(prev['生效范围'] ?? '').trim().toLowerCase()
  if (scope !== prevScope) {
    row['范围版本'] = bumpVersion(String(prev['范围版本'] ?? 'v1'))
  }
  return { row }
}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const scope = (values['生效范围'] || '').trim().toLowerCase()
  if (scope && !VALID_SCOPES.includes(scope)) {
    warnings.push(`生效范围应为${VALID_SCOPES.join(',')}之一`)
  }
  const pattern = (values['匹配模式'] || '').trim()
  if (pattern && !/\/.*\//.test(pattern) && !pattern.startsWith('*') && !pattern.includes('://')) {
    warnings.push('匹配模式应为正则表达式(/pattern/)、通配符或URL模式')
  }
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^FILT-\d{4}$/.test(docId)) {
    warnings.push('稿件标识格式应为FILT-XXXX')
  }
  const rows = listRows(MODULE)
  if (docId && rows.some(row => row['稿件标识'] === docId)) {
    warnings.push(`稿件标识 ${docId} 已被使用`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const ruleName = (values['规则名称'] || '').trim()
  if (ruleName) {
    const violations = listRows('violation')
    if (violations.length && violations.some(row => String(row['违规类型'] || '').includes(ruleName))) {
      issues.push(`规则"${ruleName}"在违规事件模块中存在关联记录`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const scopeDist: Record<string, number> = {}
  const patternStats = { regexCount: 0, domainCount: 0, wildcardCount: 0 }
  for (const row of rows) {
    const s = String(row['生效范围'] || 'unknown')
    scopeDist[s] = (scopeDist[s] || 0) + 1
    const p = String(row['匹配模式'] || '')
    if (p.startsWith('/')) patternStats.regexCount++
    else if (p.includes('://')) patternStats.domainCount++
    else if (p.includes('*')) patternStats.wildcardCount++
  }
  const confirmed = rows.filter(row => row.status === '已确认').length
  return {
    confirmedRules: confirmed,
    scopeDistribution: scopeDist,
    patternStats,
    uniquePatterns: new Set(rows.map(row => String(row['匹配模式'] || ''))).size,
    ruleCoverageScore: calcRuleCoverage(rows),
  }
}

function calcRuleCoverage(rows: EntryRow[]): number {
  if (!rows.length) return 0
  const confirmed = rows.filter(row => row.status === '已确认').length
  const scopes: Record<string, number> = {}
  for (const row of rows) {
    const s = String(row['生效范围'] || '')
    scopes[s] = (scopes[s] || 0) + 1
  }
  const scopeScore = Math.min(100, Object.keys(scopes).length * 10)
  return Math.round((confirmed / rows.length * 50 + scopeScore * 0.5))
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}聚合快照`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  const patterns = new Map<string, number>()
  for (const row of rows) {
    const pattern = String(row['匹配模式'] || '')
    patterns.set(pattern, (patterns.get(pattern) || 0) + 1)
  }
  for (const [pattern, count] of patterns) {
    if (count > 1) anomalies.push({ rowId: 0, message: `匹配模式"${pattern}"存在${count}条重复规则` })
  }
  return anomalies
}