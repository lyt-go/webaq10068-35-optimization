import type { EntryRow, GateResult } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'domain'
export const ENTITY = '跨域白名单'
export const NAME = '跨域白名单'
export const OPERATION_TERM = "登记白名单"
export const FIELDS = ["域名", "通配范围", "协议限制", "依据规则", "范围版本", "办理结果", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["域名", "通配范围", "协议限制"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记白名单": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_PROTOCOLS = ['https', 'http', 'wss', 'ws', 'ftp', '*', 'none']
const RESOURCE_TYPES = ['script', 'image', 'style', 'font', 'media', 'worker', 'navigation', 'document', 'fetch']

/** 依据规则只按稿件标识锁定具体规则，不按规则名称匹配，避免同名规则互相借用。 */
function basisRule(row: EntryRow): EntryRow | null {
  const docId = String(row['依据规则'] ?? '').trim()
  if (!docId) return null
  return listRows('filtr').find((rule) => String(rule['稿件标识']) === docId) ?? null
}

function ruleVersion(rule: EntryRow): string {
  return String(rule['范围版本'] ?? 'v1')
}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const domain = (values['域名'] || '').trim()
  if (domain && !/^(\*\.)?[a-zA-Z0-9][-a-zA-Z0-9]*(\.[a-zA-Z][-a-zA-Z0-9]*)+$/.test(domain) && domain !== '*') {
    warnings.push('域名格式不合法')
  }
  const protocol = (values['协议限制'] || '').trim().toLowerCase()
  if (protocol && !VALID_PROTOCOLS.includes(protocol)) {
    warnings.push(`协议限制应为${VALID_PROTOCOLS.join(',')}之一`)
  }
  const scope = (values['通配范围'] || '').trim().toLowerCase()
  if (scope && !RESOURCE_TYPES.includes(scope)) {
    warnings.push(`通配范围应为${RESOURCE_TYPES.join(',')}之一`)
  }
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^DOMN-\d{4}$/.test(docId)) {
    warnings.push('稿件标识格式应为DOMN-XXXX')
  }
  const basis = (values['依据规则'] || '').trim()
  if (basis && !/^FILT-\d{4}$/.test(basis)) {
    warnings.push('依据规则应为拦截规则稿件标识（FILT-XXXX）')
  } else if (basis && !listRows('filtr').some((rule) => String(rule['稿件标识']) === basis)) {
    warnings.push(`依据规则 ${basis} 不存在`)
  }
  const rows = listRows(MODULE)
  if (domain && rows.some(row => String(row['域名'] || '').trim() === domain)) {
    warnings.push(`域名"${domain}"已在白名单中`)
  }
  return missing.length ? missing : warnings
}

/** 动作闸门：提交确认时快照依据规则的范围版本；登记白名单时校验覆盖关系与版本。 */
export function actionGate(action: string, row: EntryRow): GateResult {
  if (action !== '提交确认' && action !== '登记白名单') return null
  const docId = String(row['依据规则'] ?? '').trim()
  if (!docId) {
    return {
      ok: false,
      message: '未指定依据规则：请从拦截规则进入复核，或编辑本条补上依据规则稿件标识',
      patch: { 办理结果: `${action}驳回：缺少依据规则` },
    }
  }
  const rule = basisRule(row)
  if (!rule) {
    return {
      ok: false,
      message: `依据规则 ${docId} 不存在，无法${action}`,
      patch: { 办理结果: `${action}驳回：依据规则 ${docId} 不存在` },
    }
  }
  if (action === '提交确认') return null
  const scope = String(rule['生效范围'] ?? '').trim().toLowerCase()
  const resType = String(row['通配范围'] ?? '').trim().toLowerCase()
  const version = ruleVersion(rule)
  if (scope !== 'global' && scope !== resType) {
    return {
      ok: false,
      message: `依据规则 ${docId} 现行生效范围为 ${scope}，不覆盖 ${resType} 资源，登记驳回`,
      patch: { 办理结果: `登记驳回：依据 ${docId}（${version}）范围 ${scope} 不覆盖 ${resType}` },
    }
  }
  const reviewed = String(row['范围版本'] ?? '').trim()
  if (reviewed !== version) {
    return {
      ok: false,
      message: `依据规则 ${docId} 范围版本已变更（核对时 ${reviewed || '无'} → 现行 ${version}），需重新提交核对后再登记`,
      patch: { 办理结果: `待重新核对：依据 ${docId} 范围版本 ${reviewed || '无'} → ${version}` },
    }
  }
  return null
}

/** 动作落盘时同步快照与办理结果。 */
export function actionPatch(action: string, row: EntryRow): Record<string, string> | null {
  const rule = basisRule(row)
  if (!rule) return null
  const docId = String(rule['稿件标识'])
  const version = ruleVersion(rule)
  if (action === '提交确认') {
    return { 范围版本: version, 办理结果: `已核对（依据 ${docId} ${version}），待登记` }
  }
  if (action === '登记白名单') {
    return { 范围版本: version, 办理结果: `已登记（依据 ${docId} ${version}）` }
  }
  return null
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const domainName = (values['域名'] || '').trim()
  if (domainName) {
    const redirects = listRows('redirect')
    if (redirects.length && redirects.some(row => {
      const url = String(row['起始URL'] || '')
      return url.includes(domainName)
    })) {
      issues.push(`域名"${domainName}"在重定向链模块中被引用`)
    }
    const protocs = listRows('protoc')
    if (protocs.length && protocs.some(row => {
      const url = String(row['请求URL'] || '')
      return url.includes(domainName)
    })) {
      issues.push(`域名"${domainName}"在协议检查模块中被引用`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const protocolDist: Record<string, number> = {}
  let wildcardCount = 0
  let subdomainWildcardCount = 0
  for (const row of rows) {
    protocolDist[String(row['协议限制'] || '*')] = (protocolDist[String(row['协议限制'] || '*')] || 0) + 1
    const domain = String(row['域名'] || '')
    if (domain === '*') wildcardCount++
    else if (domain.startsWith('*.')) subdomainWildcardCount++
  }
  const confirmed = rows.filter(row => row.status === '已确认').length
  return {
    confirmedDomains: confirmed,
    uniqueDomains: new Set(rows.map(row => String(row['域名'] || ''))).size,
    wildcardCount,
    subdomainWildcardCount,
    protocolDistribution: protocolDist,
    domainSecurityScore: calcDomainSecurity(rows),
  }
}

function calcDomainSecurity(rows: EntryRow[]): number {
  if (!rows.length) return 0
  const confirms = rows.filter(row => row.status === '已确认').length
  const wildcards = rows.filter(row => String(row['域名'] || '') === '*').length
  const riskPenalty = wildcards * 5
  return Math.round(Math.max(0, (confirms / rows.length * 100) - riskPenalty))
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
  for (const row of rows) {
    if (String(row['域名'] || '').trim() === '*') {
      anomalies.push({ rowId: Number(row.id), message: `白名单包含全域通配符*，存在安全风险` })
    }
    if (String(row['协议限制'] || '').trim().toLowerCase() === 'none') {
      anomalies.push({ rowId: Number(row.id), message: `域${row['域名']}无协议限制，可被任意协议访问` })
    }
  }
  return anomalies
}