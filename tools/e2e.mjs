import { chromium } from 'playwright-core'

// 端到端验证：gzip 生产预览 + 冷缓存 Chromium。
// 覆盖：首开脚本预算、900 条分页与 300 条命中、同名规则区分、
// 交叠更正场景的白名单审批资格、普通小清单登记、重开后的持久化。
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const EXEC = process.env.CHROME_PATH ?? '/opt/s11-playwright-browsers/chromium-1194/chrome-linux/chrome'

let failures = 0
function check(name, cond, detail = '') {
  const ok = Boolean(cond)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —— ${detail}` : ''}`)
  if (!ok) failures++
}

const browser = await chromium.launch({
  executablePath: EXEC,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const context = await browser.newContext()
const pageA = await context.newPage()

// —— 网络计量：统计到达浏览器的脚本（含响应头，CDP encodedDataLength）——
const cdp = await context.newCDPSession(pageA)
await cdp.send('Network.enable')
const reqType = new Map()
let scriptBytes = 0
let scriptCount = 0
cdp.on('Network.requestWillBeSent', (e) => reqType.set(e.requestId, e.type))
cdp.on('Network.loadingFinished', (e) => {
  if (reqType.get(e.requestId) === 'Script') {
    scriptBytes += e.encodedDataLength
    scriptCount++
  }
})

// —— 1. 冷缓存首开拦截规则页 ——
const t0 = Date.now()
await pageA.goto(`${BASE}/filtr`, { waitUntil: 'domcontentloaded' })
await pageA.waitForSelector('tr[data-testid^="row-"]')
const firstOpenMs = Date.now() - t0
await pageA.waitForTimeout(300)

const initialRows = await pageA.locator('tr[data-testid^="row-"]').count()
const footText = await pageA.locator('.page-foot').innerText()
check('首开列出第一页 300 条（共 900 条）', initialRows === 300 && footText.includes('共 900 条'), `rows=${initialRows} footer="${footText.split('·')[0].trim()}"`)
const pagerText = await pageA.locator('[data-testid="page-info"]').innerText()
check('分页器显示 第 1 / 3 页', pagerText.includes('1 / 3'), pagerText)
check('首开脚本总量 < 45000 B', scriptBytes < 45000, `${scriptBytes} B / ${scriptCount} 个脚本`)
console.log(`      首开渲染耗时约 ${firstOpenMs} ms`)

// —— 2. 名称包含检索：900 条中命中 300 条 ——
const t1 = Date.now()
await pageA.locator('[data-testid="filter-规则名称"]').fill('批量')
await pageA.locator('[data-testid="query"]').click()
await pageA.waitForFunction(() => document.querySelector('.page-foot')?.textContent?.includes('共 300 条'))
const searchMs = Date.now() - t1
const hitRows = await pageA.locator('tr[data-testid^="row-"]').count()
check('按规则名「批量」检索列出 300 条命中', hitRows === 300, `rows=${hitRows}`)
check('检索后分页器消失（300 条一页列全）', (await pageA.locator('[data-testid="pager"]').count()) === 0)
check('检索未引入新脚本，总量仍 < 45000 B', scriptBytes < 45000, `${scriptBytes} B / ${scriptCount} 个脚本`)
console.log(`      检索+渲染耗时约 ${searchMs} ms`)

// —— 3. 同名规则按稿件标识+生效范围区分 ——
await pageA.locator('[data-testid="reset"]').click()
await pageA.waitForFunction(() => document.querySelector('.page-foot')?.textContent?.includes('共 900 条'))
await pageA.locator('[data-testid="filter-规则名称"]').fill('交班演练规则')
await pageA.locator('[data-testid="query"]').click()
await pageA.waitForFunction(() => document.querySelectorAll('tr[data-testid^="row-"]').length === 2)
check('同名「交班演练规则」命中 2 条', true)
await pageA.locator('[data-testid="filter-稿件标识"]').fill('FILT-0899')
await pageA.locator('[data-testid="query"]').click()
await pageA.waitForFunction(() => document.querySelectorAll('tr[data-testid^="row-"]').length === 1)
const scopeCell = await pageA.locator('[data-testid="row-899"] td').nth(2).innerText()
const verCell = await pageA.locator('[data-testid="row-899"] td').nth(3).innerText()
check('按稿件标识定位到 FILT-0899（global / v1）', scopeCell === 'global' && verCell === 'v1', `scope=${scopeCell} ver=${verCell}`)

// —— 4. 从规则进入跨域白名单复核 ——
await pageA.locator('[data-testid="link-899-白名单复核"]').click()
await pageA.waitForFunction(() => location.pathname === '/domain')
await pageA.waitForSelector('tr[data-testid^="row-"]')
const basisFilter = await pageA.locator('[data-testid="filter-依据规则"]').inputValue()
const domainRows = await pageA.locator('tr[data-testid^="row-"]').count()
check('跳转白名单页并自动按依据规则过滤', basisFilter === 'FILT-0899' && domainRows === 2, `basis=${basisFilter} rows=${domainRows}`)
const assetsVer = await pageA.locator('[data-testid="row-1"] td').nth(4).innerText()
const imagesVer = await pageA.locator('[data-testid="row-2"] td').nth(4).innerText()
check('两份白名单核对快照均为 v1、待确认', assetsVer === 'v1' && imagesVer === 'v1', `assets=${assetsVer} images=${imagesVer}`)

// —— 5. 另一标签把 FILT-0899 生效范围从 global 更正为 script ——
const pageB = await context.newPage()
await pageB.goto(`${BASE}/filtr`, { waitUntil: 'domcontentloaded' })
await pageB.waitForSelector('tr[data-testid^="row-"]')
await pageB.locator('[data-testid="filter-稿件标识"]').fill('FILT-0899')
await pageB.locator('[data-testid="query"]').click()
await pageB.waitForSelector('[data-testid="row-899"]')
await pageB.locator('[data-testid="edit-899"]').click()
await pageB.locator('[data-testid="edit-生效范围"]').fill('script')
await pageB.locator('[data-testid="submit-edit"]').click()
await pageB.waitForFunction(() => document.querySelector('[data-testid="row-899"] td:nth-child(4)')?.textContent === 'v2')
const scopeAfter = await pageB.locator('[data-testid="row-899"] td').nth(2).innerText()
check('另一标签更正生效范围 global→script，版本升至 v2', scopeAfter === 'script', `scope=${scopeAfter} ver=v2`)

// —— 6. 接班人回到标签 A（不刷新、不重新指定依据）直接登记 ——
// storage 事件已让标签 A 的缓存失效，闸门读取的是更正后的规则。
await pageA.bringToFront()
await pageA.locator('[data-testid="action-2-登记白名单"]').click()
await pageA.waitForSelector('[data-testid="error-text"]')
const imgErr = await pageA.locator('[data-testid="error-text"]').innerText()
check('图片白名单登记被驳回：范围不覆盖', imgErr.includes('不覆盖 image') && imgErr.includes('FILT-0899'), imgErr)
const imgResult = await pageA.locator('[data-testid="row-2"] td').nth(5).innerText()
const imgStatus = await pageA.locator('[data-testid="row-2"] td').nth(10).innerText()
check('图片白名单失去通过资格（驳回落盘、仍待确认）', imgResult.includes('登记驳回') && imgStatus === '待确认', `结果="${imgResult}" 状态=${imgStatus}`)
check('同名 FILT-0900（image）未被借用', !imgResult.includes('FILT-0900'), `办理结果仅引用 ${imgResult.match(/FILT-\d+/)?.[0]}`)

await pageA.locator('[data-testid="action-1-登记白名单"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="error-text"]')?.textContent?.includes('范围版本已变更'))
const scriptErr = await pageA.locator('[data-testid="error-text"]').innerText()
check('脚本白名单因版本变更需重新核对', scriptErr.includes('v1') && scriptErr.includes('v2'), scriptErr)

// 重新核对（提交确认）后应能继续完成办理
await pageA.locator('[data-testid="action-1-提交确认"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="row-1"] td:nth-child(5)')?.textContent === 'v2')
await pageA.locator('[data-testid="action-1-登记白名单"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="row-1"] td:nth-child(11)')?.textContent === '已确认')
const assetsResult = await pageA.locator('[data-testid="row-1"] td').nth(5).innerText()
check('脚本白名单重新核对后登记成功', assetsResult.includes('已登记（依据 FILT-0899 v2）'), assetsResult)

// —— 7. 重开页面核对持久化 ——
await pageA.reload({ waitUntil: 'domcontentloaded' })
await pageA.waitForSelector('tr[data-testid^="row-"]')
const imgAfter = await pageA.locator('[data-testid="row-2"] td').nth(5).innerText()
const imgStatusAfter = await pageA.locator('[data-testid="row-2"] td').nth(10).innerText()
const assetsAfter = await pageA.locator('[data-testid="row-1"] td').nth(5).innerText()
const assetsStatusAfter = await pageA.locator('[data-testid="row-1"] td').nth(10).innerText()
check('重开后两份办理结果可查', imgAfter.includes('登记驳回') && assetsAfter.includes('已登记'), `图片="${imgAfter}" 脚本="${assetsAfter}"`)
check('重开后状态可查（图片待确认 / 脚本已确认）', imgStatusAfter === '待确认' && assetsStatusAfter === '已确认')
// 重开后图片白名单依然没有依据原规则通过的资格
await pageA.locator('[data-testid="action-2-登记白名单"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="error-text"]')?.textContent?.includes('不覆盖 image'))
const imgRetry = await pageA.locator('[data-testid="row-2"] td').nth(10).innerText()
check('重开后图片白名单仍无通过资格', imgRetry === '待确认', `状态=${imgRetry}`)
await pageA.goto(`${BASE}/filtr`, { waitUntil: 'domcontentloaded' })
await pageA.waitForSelector('tr[data-testid^="row-"]')
await pageA.locator('[data-testid="filter-稿件标识"]').fill('FILT-0899')
await pageA.locator('[data-testid="query"]').click()
await pageA.waitForSelector('[data-testid="row-899"]')
const ruleScope = await pageA.locator('[data-testid="row-899"] td').nth(2).innerText()
const ruleVer = await pageA.locator('[data-testid="row-899"] td').nth(3).innerText()
check('重开后规则范围版本可查（script / v2）', ruleScope === 'script' && ruleVer === 'v2', `${ruleScope} / ${ruleVer}`)

// —— 8. 普通小清单：从规则进入，登记→核对→登记白名单 ——
await pageA.locator('[data-testid="reset"]').click()
await pageA.waitForSelector('[data-testid="row-6"]')
const normalScope = await pageA.locator('[data-testid="row-6"] td').nth(2).innerText()
await pageA.locator('[data-testid="link-6-白名单复核"]').click()
await pageA.waitForFunction(() => location.pathname === '/domain')
await pageA.waitForSelector('[data-testid="open-create"]')
await pageA.locator('[data-testid="open-create"]').click()
const prefilled = await pageA.locator('[data-testid="create-依据规则"]').inputValue()
check('从规则进入时依据规则已预填', prefilled === 'FILT-0006', prefilled)
await pageA.locator('[data-testid="create-域名"]').fill('cdn-normal.example.test')
await pageA.locator('[data-testid="create-通配范围"]').fill(normalScope)
await pageA.locator('[data-testid="create-协议限制"]').fill('https')
await pageA.locator('[data-testid="create-稿件标识"]').fill('DOMN-0100')
await pageA.locator('[data-testid="create-经手编辑"]').fill('值班员甲')
await pageA.locator('[data-testid="create-登记日期"]').fill('2026-12-09')
await pageA.locator('[data-testid="submit-create"]').click()
await pageA.waitForSelector('[data-testid="row-4"]')
const newStatus = await pageA.locator('[data-testid="row-4"] td').nth(10).innerText()
check('普通小清单登记为草稿', newStatus === '草稿', newStatus)
await pageA.locator('[data-testid="action-4-提交确认"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="row-4"] td:nth-child(11)')?.textContent === '待确认')
await pageA.locator('[data-testid="action-4-登记白名单"]').click()
await pageA.waitForFunction(() => document.querySelector('[data-testid="row-4"] td:nth-child(11)')?.textContent === '已确认')
const normalResult = await pageA.locator('[data-testid="row-4"] td').nth(5).innerText()
check('普通小清单完成登记（依据 FILT-0006 v1）', normalResult.includes('已登记（依据 FILT-0006 v1）'), normalResult)

// —— 9. 运营概览统计 ——
await pageA.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
await pageA.waitForSelector('.data-table tbody tr')
const overview = await pageA.locator('.data-table tbody').innerText()
check('概览页统计拦截规则 900 条', /拦截规则\s+900/.test(overview.replace(/\n/g, ' ')), overview.split('\n').slice(0, 4).join(' '))

console.log(`\n${failures === 0 ? '全部通过' : `${failures} 项未通过`}`)
await browser.close()
process.exit(failures === 0 ? 0 : 1)
