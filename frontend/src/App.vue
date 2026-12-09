<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">脚本拦截看板</h1>
      <nav class="nav-list">
        <a
          v-for="item in navItems"
          :key="item.path"
          :href="item.path"
          class="nav-item"
          :class="{ 'router-link-active': isActive(item.path), 'router-link-exact-active': isActive(item.path), active: isActive(item.path) }"
          @click.prevent="navigate(item.path)"
        >
          {{ item.label }}
        </a>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。</span>
      </header>
      <Overview v-if="!moduleKey" />
      <WorkbenchView v-else :key="moduleKey" :module-key="moduleKey" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import { MODULE_BY_KEY } from '@/data/modules'
import { navigate, route } from '@/router'

const navItems = [{ label: "运营概览", path: "/" }, { label: "拦截规则", path: "/filtr" }, { label: "跨域白名单", path: "/domain" }, { label: "脚本标签", path: "/script" }, { label: "CSP策略", path: "/csp" }, { label: "违规事件", path: "/violation" }, { label: "注入检测", path: "/inject" }, { label: "沙箱隔离", path: "/sandbox" }, { label: "内嵌框架", path: "/iframe" }, { label: "Cookie策略", path: "/cookie" }, { label: "重定向链", path: "/redirect" }, { label: "表单提交", path: "/form" }, { label: "存储审计", path: "/storage" }, { label: "Worker审查", path: "/worker" }, { label: "eval追踪", path: "/eval" }, { label: "导航策略", path: "/nav" }, { label: "协议检查", path: "/protoc" }, { label: "资源哈希", path: "/hash" }, { label: "污点汇集", path: "/sink" }]

const moduleKey = computed(() => {
  const key = route.path.replace(/\/+$/, '').slice(1)
  return MODULE_BY_KEY.has(key) ? key : ''
})

function isActive(path: string): boolean {
  return route.path === path
}
</script>
