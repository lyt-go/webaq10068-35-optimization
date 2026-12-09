<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="onSearch">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
            <button class="link" type="button" :data-testid="`edit-${row.id}`" @click="openEdit(row)">编辑</button>
            <button
              v-for="link in meta.links ?? []"
              :key="link.label"
              class="link"
              type="button"
              :data-testid="`link-${row.id}-${link.label}`"
              @click="followLink(link, row)"
            >
              {{ link.label }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="pageCount > 1" class="pager" data-testid="pager">
      <button class="btn ghost" data-testid="prev-page" type="button" :disabled="page <= 1" @click="gotoPage(page - 1)">
        上一页
      </button>
      <span data-testid="page-info">第 {{ page }} / {{ pageCount }} 页</span>
      <button class="btn ghost" data-testid="next-page" type="button" :disabled="page >= pageCount" @click="gotoPage(page + 1)">
        下一页
      </button>
    </div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in editableFields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <div v-if="showEdit" class="modal-backdrop" data-testid="edit-modal">
      <form class="modal" @submit.prevent="submitEdit">
        <h3>编辑{{ meta.entity }}（编号 {{ editId }}）</h3>
        <label v-for="field in editableFields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="editValues[field]" :data-testid="`edit-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showEdit = false">取消</button>
          <button class="btn primary" data-testid="submit-edit" type="submit" :disabled="saving">
            {{ saving ? '保存中…' : '保存修改' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录 · 每页 {{ pageSize }} 条</span>
      <span v-if="errorMessage" class="error-text" data-testid="error-text">{{ errorMessage }}</span>
      <span v-else-if="notice" class="notice-text" data-testid="notice-text">{{ notice }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  PAGE_SIZE,
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
  updateEntry,
} from '@/api/local-service'
import type { EntryRow, ModuleLink } from '@/data/types'
import { navigate, route } from '@/router'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const rows = ref<EntryRow[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = PAGE_SIZE
const statusCounts = ref<Record<string, number>>({})
const errorMessage = ref('')
const notice = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.filterFields ?? meta.fields.slice(0, 3)
const editableFields = meta.fields.filter((field) => !(meta.autoFields ?? []).includes(field))
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const showEdit = ref(false)
const saving = ref(false)
const editId = ref(0)
const editValues = ref<Record<string, string>>({})

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: statusCounts.value[meta.statuses[1]] ?? 0 },
  {
    label: meta.metrics[2],
    value:
      statusCounts.value[meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1]] ?? 0,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({ status, count: statusCounts.value[status] ?? 0 })),
)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

function resetFilters() {
  filters.value = {}
  page.value = 1
  void reload()
}

function onSearch() {
  page.value = 1
  void reload()
}

function gotoPage(target: number) {
  page.value = target
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function basisPrefill(): Record<string, string> {
  const basis = route.query.basis
  return basis && meta.fields.includes('依据规则') ? { 依据规则: basis } : {}
}

function openCreate() {
  createValues.value = {
    ...Object.fromEntries(editableFields.map((field) => [field, ''])),
    ...basisPrefill(),
  }
  errorMessage.value = ''
  notice.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    notice.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

function openEdit(row: EntryRow) {
  editId.value = Number(row.id)
  editValues.value = Object.fromEntries(editableFields.map((field) => [field, String(row[field] ?? '')]))
  errorMessage.value = ''
  notice.value = ''
  showEdit.value = true
}

async function submitEdit() {
  saving.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const result = await updateEntry(meta.key, editId.value, editValues.value)
    if (!result.ok) throw new Error(result.message)
    showEdit.value = false
    notice.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    saving.value = false
  }
}

function followLink(link: ModuleLink, row: EntryRow) {
  const param = encodeURIComponent(String(row[link.paramField] ?? ''))
  navigate(`/${link.target}?basis=${param}`)
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  notice.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    // 驳回也会落盘办理结果，无论成败都刷新列表。
    if (result.ok) notice.value = result.message
    else errorMessage.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  try {
    const payload = await listEntries(meta.key, filters.value, page.value, pageSize)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    page.value = payload.page
    statusCounts.value = payload.statusCounts
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(() => {
  // 从拦截规则带依据跳转进来时，直接按依据规则过滤，不用再指定一次。
  const basis = route.query.basis
  if (basis && filterFields.includes('依据规则')) {
    filters.value = { ...filters.value, 依据规则: basis }
  }
  void reload()
})
</script>
