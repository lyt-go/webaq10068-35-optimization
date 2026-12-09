import { MODULES } from './modules'
import type { EntryRow } from './types'

// 示例数据：首次打开时播种，之后浏览器里的改动优先，重置才会回到这份。
// 900 条拦截规则用程序生成，避免把大表字面量打进脚本包。

const SCOPES = ['script', 'image', 'style', 'font', 'media', 'global']
const EDITORS = ['陈航', '李瑾', '王策', '赵岚']

function pad(num: number): string {
  return String(num).padStart(4, '0')
}

function filtrRow(id: number, name: string, note: string): EntryRow {
  return {
    id,
    status: ['草稿', '待确认', '已确认'][id % 3],
    pending: id % 3 !== 2,
    abnormal: false,
    规则名称: name,
    匹配模式: `*.cdn-${pad(id)}.example.test`,
    生效范围: SCOPES[id % SCOPES.length],
    范围版本: 'v1',
    稿件标识: `FILT-${pad(id)}`,
    经手编辑: EDITORS[id % EDITORS.length],
    登记日期: `2026-${String(9 + (id % 3)).padStart(2, '0')}-${pad(1 + (id % 28))}`,
    备注: note,
  }
}

function buildFiltr(): EntryRow[] {
  const rows: EntryRow[] = []
  for (let id = 1; id <= 898; id++) {
    const batch = id <= 300
    rows.push(
      filtrRow(id, batch ? `批量拦截规则-${pad(id)}` : `专项拦截规则-${pad(id)}`, batch ? '批量样例' : '专项样例'),
    )
  }
  // 交班演练：两条同名规则，靠稿件标识区分；FILT-0899 的生效范围稍后会从 global 更正为 script。
  rows.push({
    id: 899,
    status: '已确认',
    pending: false,
    abnormal: false,
    规则名称: '交班演练规则',
    匹配模式: '/^https:\\/\\/assets\\.example\\.test\\//',
    生效范围: 'global',
    范围版本: 'v1',
    稿件标识: 'FILT-0899',
    经手编辑: '陈航',
    登记日期: '2026-09-15',
    备注: '交班演练：原规则，生效范围待更正',
  })
  rows.push({
    id: 900,
    status: '已确认',
    pending: false,
    abnormal: false,
    规则名称: '交班演练规则',
    匹配模式: '/^https:\\/\\/images\\.example\\.test\\//',
    生效范围: 'image',
    范围版本: 'v1',
    稿件标识: 'FILT-0900',
    经手编辑: '李瑾',
    登记日期: '2026-09-15',
    备注: '交班演练：同名规则，范围保持 image',
  })
  return rows
}

function buildDomain(): EntryRow[] {
  // 两份已提交确认、尚未登记的白名单，依据规则都是 FILT-0899（核对时范围版本 v1）。
  return [
    {
      id: 1,
      status: '待确认',
      pending: true,
      abnormal: false,
      域名: 'assets.example.test',
      通配范围: 'script',
      协议限制: 'https',
      依据规则: 'FILT-0899',
      范围版本: 'v1',
      办理结果: '已核对（依据 FILT-0899 v1），待登记',
      稿件标识: 'DOMN-0001',
      经手编辑: '陈航',
      登记日期: '2026-09-16',
      备注: '脚本资源白名单',
    },
    {
      id: 2,
      status: '待确认',
      pending: true,
      abnormal: false,
      域名: 'images.example.test',
      通配范围: 'image',
      协议限制: 'https',
      依据规则: 'FILT-0899',
      范围版本: 'v1',
      办理结果: '已核对（依据 FILT-0899 v1），待登记',
      稿件标识: 'DOMN-0002',
      经手编辑: '陈航',
      登记日期: '2026-09-16',
      备注: '图片资源白名单',
    },
    {
      id: 3,
      status: '草稿',
      pending: true,
      abnormal: false,
      域名: 'static.example.test',
      通配范围: 'font',
      协议限制: 'https',
      依据规则: '',
      范围版本: '',
      办理结果: '',
      稿件标识: 'DOMN-0003',
      经手编辑: '王策',
      登记日期: '2026-09-17',
      备注: '普通小清单样例',
    },
  ]
}

function buildGeneric(key: string, name: string, fields: string[]): EntryRow[] {
  return [1, 2, 3].map((id) => ({
    id,
    status: ['草稿', '待确认', '已确认'][id - 1],
    pending: id !== 3,
    abnormal: id === 2,
    ...Object.fromEntries(fields.map((field) => [field, `${name}样例${id}`])),
    登记日期: `2026-09-0${id}`,
  }))
}

function buildSeed(): Record<string, EntryRow[]> {
  const seed: Record<string, EntryRow[]> = {}
  for (const meta of MODULES) {
    if (meta.key === 'filtr') seed[meta.key] = buildFiltr()
    else if (meta.key === 'domain') seed[meta.key] = buildDomain()
    else seed[meta.key] = buildGeneric(meta.key, meta.name, meta.fields)
  }
  return seed
}

export const SEED_ROWS: Record<string, EntryRow[]> = buildSeed()
