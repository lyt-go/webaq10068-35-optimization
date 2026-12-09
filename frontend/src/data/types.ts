/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleLink = {
  label: string
  target: string
  paramField: string
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
  /** 筛选栏字段；缺省取 fields 前三个 */
  filterFields?: string[]
  /** 自动维护的字段：不出现在登记/编辑表单里 */
  autoFields?: string[]
  /** 行内跨模块跳转链接（如从拦截规则进入跨域白名单复核） */
  links?: ModuleLink[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
  /** 全部命中记录（不只是当前页）的状态分布 */
  statusCounts: Record<string, number>
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 动作闸门结果：ok 为 false 时动作被拒绝，patch 会落盘到当前行（如办理结果）。 */
export type GateResult = {
  ok: boolean
  message?: string
  patch?: Record<string, string>
} | null

/** 各业务模块可按需实现的钩子，全部由 local-service 统一调用。 */
export type DomainHooks = {
  validate?: (values: Record<string, string>) => string[]
  createDefaults?: () => Record<string, string>
  applyUpdate?: (prev: EntryRow, next: EntryRow) => { row?: EntryRow; issues?: string[] } | void
  actionGate?: (action: string, row: EntryRow) => GateResult
  actionPatch?: (action: string, row: EntryRow) => Record<string, string> | null
  actionTarget?: (action: string) => string | undefined
}
