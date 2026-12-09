import { reactive } from 'vue'

// 轻量路由：history API + 响应式路径，替代 vue-router 以控制首开脚本体积。
function readQuery(): Record<string, string> {
  const params = new URLSearchParams(window.location.search)
  const query: Record<string, string> = {}
  params.forEach((value, key) => {
    query[key] = value
  })
  return query
}

export const route = reactive({
  path: window.location.pathname,
  query: readQuery(),
})

function sync() {
  route.path = window.location.pathname
  route.query = readQuery()
}

export function navigate(to: string): void {
  window.history.pushState(null, '', to)
  sync()
}

window.addEventListener('popstate', sync)
