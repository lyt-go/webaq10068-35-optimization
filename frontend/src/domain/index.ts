import type { DomainHooks } from '@/data/types'

// 领域模块按需加载：首开只带列表与筛选，登记/编辑/动作流转时才拉取对应模块。
const LOADERS: Record<string, () => Promise<DomainHooks>> = {
  filtr: () => import('./filtr'),
  domain: () => import('./domain'),
  script: () => import('./script'),
  csp: () => import('./csp'),
  violation: () => import('./violation'),
  inject: () => import('./inject'),
  sandbox: () => import('./sandbox'),
  iframe: () => import('./iframe'),
  cookie: () => import('./cookie'),
  redirect: () => import('./redirect'),
  form: () => import('./form'),
  storage: () => import('./storage'),
  worker: () => import('./worker'),
  eval: () => import('./eval'),
  nav: () => import('./nav'),
  protoc: () => import('./protoc'),
  hash: () => import('./hash'),
  sink: () => import('./sink'),
}

export async function domainFor(key: string): Promise<DomainHooks> {
  const load = LOADERS[key]
  if (!load) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return load()
}
