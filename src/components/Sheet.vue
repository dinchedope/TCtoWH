<script setup>
import { ref, onMounted, computed } from 'vue'
import { openDB } from 'idb'

// ---- IndexedDB настройки ----
const DB_NAME = 'scanner-db'
const DB_VERSION = 2
const STORE_SCANS = 'scans'
const STORE_SESSION = 'session_scans'

const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db, oldVersion) {
    if (!db.objectStoreNames.contains(STORE_SCANS)) {
      const store = db.createObjectStore(STORE_SCANS, {
        keyPath: 'id',
        autoIncrement: true,
      })
      store.createIndex('box', 'box')
      store.createIndex('ean', 'ean')
      store.createIndex('box_ean', ['box', 'ean'], { unique: true })
    }

    if (!db.objectStoreNames.contains(STORE_SESSION)) {
      const store = db.createObjectStore(STORE_SESSION, {
        keyPath: 'id',
        autoIncrement: true,
      })
      store.createIndex('box', 'box')
      store.createIndex('ean', 'ean')
    }
  },
})

// ---- состояние ----
const sessionScans = ref([])
const scans = ref([])

const message = ref('')
const messageType = ref('') // 'error' | 'info' | ''
const sessionCollapsed = ref(false)

// фильтр: по какому полю и чем
const filterField = ref('') // '', 'id', 'box', 'ean', 'createdAt'
const filterValue = ref('')

// сортировка: активная колонка и направление
const sortBy = ref(null) // null | 'id' | 'box' | 'ean' | 'createdAt'
const sortDir = ref('desc') // 'asc' | 'desc'

// загрузка
const loadSessionScans = async () => {
  const db = await dbPromise
  sessionScans.value = await db.getAll(STORE_SESSION)
}

const loadScans = async () => {
  const db = await dbPromise
  scans.value = await db.getAll(STORE_SCANS)
}

onMounted(async () => {
  await Promise.all([loadSessionScans(), loadScans()])
})

const showMessage = (text, type = 'info') => {
  message.value = text
  messageType.value = type
}

const clearSession = async () => {
  if (!confirm('Очистить данные текущей сессии? История не тронется.')) return
  const db = await dbPromise
  await db.clear(STORE_SESSION)
  sessionScans.value = []
  showMessage('Сессионные данные очищены.', 'info')
}

// --- сортировка по клику по заголовку ---

const setSort = (field) => {
  if (sortBy.value === field) {
    // переключаем направление
    sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
    // выбираем новую колонку, начинаем с убывания
    sortBy.value = field
    sortDir.value = 'desc'
  }
}

const sortIndicator = (field) => {
  if (sortBy.value !== field) return ''
  return sortDir.value === 'desc' ? '▼' : '▲'
}

// --- фильтрация + сортировка ---

const applyFilterAndSort = (itemsRef) =>
  computed(() => {
    const items = itemsRef.value ?? []
    let result = items

    const field = filterField.value
    const raw = filterValue.value.trim()
    const q = raw.toLowerCase()

    if (field && raw) {
      result = items.filter((row) => {
        switch (field) {
          case 'id': {
            const idStr = (row.id ?? '').toString()
            return idStr.includes(raw)
          }
          case 'box': {
            const boxStr = (row.box ?? '').toString().toLowerCase()
            return boxStr.includes(q)
          }
          case 'ean': {
            const eanStr = (row.ean ?? '').toString().toLowerCase()
            return eanStr.includes(q)
          }
          case 'createdAt': {
            const dateStr = row.createdAt
              ? new Date(row.createdAt).toLocaleString().toLowerCase()
              : ''
            return dateStr.includes(q)
          }
          default:
            return true
        }
      })
    }

    if (!sortBy.value) {
      // сортировка не выбрана — возвращаем как есть (после фильтра)
      return result
    }

    const dir = sortDir.value === 'asc' ? 1 : -1

    return [...result].sort((a, b) => {
      let av
      let bv

      switch (sortBy.value) {
        case 'id':
          av = a.id ?? 0
          bv = b.id ?? 0
          break
        case 'box':
          av = (a.box ?? '').toString().toLowerCase()
          bv = (b.box ?? '').toString().toLowerCase()
          break
        case 'ean':
          av = (a.ean ?? '').toString().toLowerCase()
          bv = (b.ean ?? '').toString().toLowerCase()
          break
        case 'createdAt':
        default:
          av = a.createdAt ? new Date(a.createdAt).getTime() : 0
          bv = b.createdAt ? new Date(b.createdAt).getTime() : 0
          break
      }

      if (av < bv) return -1 * dir
      if (av > bv) return 1 * dir
      return 0
    })
  })

const sessionScansView = applyFilterAndSort(sessionScans)
const scansView = applyFilterAndSort(scans)
</script>

<template>
  <div class="container">
    <h1 class="mb-3">Просмотр данных сканирования</h1>

    <!-- Сообщение пользователю -->
    <div v-if="message" class="mb-3">
      <div
        class="alert"
        :class="{
          'alert-danger': messageType === 'error',
          'alert-info': messageType === 'info',
        }"
      >
        {{ message }}
      </div>
    </div>

    <!-- Фильтр -->
    <section class="mb-4">
      <h2 class="h5 mb-2">Фильтр</h2>
      <div class="row g-2 align-items-end">
        <div class="col-sm-4">
          <label class="form-label">Фильтровать по</label>
          <select
            v-model="filterField"
            class="form-select"
            @change="filterValue = ''"
          >
            <option value="">Без фильтра</option>
            <option value="id">Номеру записи (ID)</option>
            <option value="box">Box</option>
            <option value="ean">EAN</option>
            <option value="createdAt">Времени</option>
          </select>
        </div>
        <div class="col-sm-8">
          <label class="form-label">Значение фильтра</label>
          <input
            v-model="filterValue"
            type="text"
            class="form-control"
            :disabled="!filterField"
            placeholder="Введите значение для выбранного поля"
          />
        </div>
      </div>
    </section>

    <hr />

    <!-- Текущая сессия -->
    <section class="mb-4">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <h2 class="h4 mb-0">Текущая сессия</h2>
        <div class="d-flex gap-2">
          <button
            class="btn btn-sm btn-outline-danger"
            @click="clearSession"
            :disabled="!sessionScans.length"
          >
            Очистить сессию
          </button>
          <button
            class="btn btn-sm btn-outline-light"
            @click="sessionCollapsed = !sessionCollapsed"
          >
            {{ sessionCollapsed ? 'Показать' : 'Свернуть' }}
          </button>
        </div>
      </div>

      <div v-if="!sessionCollapsed">
        <table
          v-if="sessionScansView.length"
          class="table table-sm table-striped table-dark align-middle"
        >
          <thead>
            <tr>
              <th class="sortable" @click="setSort('id')">
                ID <span class="sort-indicator">{{ sortIndicator('id') }}</span>
              </th>
              <th class="sortable" @click="setSort('ean')">
                EAN
                <span class="sort-indicator">{{ sortIndicator('ean') }}</span>
              </th>
              <th class="sortable" @click="setSort('box')">
                Box
                <span class="sort-indicator">{{ sortIndicator('box') }}</span>
              </th>
              <th class="sortable" @click="setSort('createdAt')">
                Когда
                <span class="sort-indicator">
                  {{ sortIndicator('createdAt') }}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in sessionScansView" :key="row.id">
              <td>{{ row.id }}</td>
              <td>{{ row.ean }}</td>
              <td>{{ row.box }}</td>
              <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="text-muted">
          Под текущим фильтром в этой сессии нет записей.
        </p>
      </div>
    </section>

    <hr />

    <!-- Вся история -->
    <section class="mb-4">
      <h2 class="h4 mb-2">Вся история (scans)</h2>

      <table
        v-if="scansView.length"
        class="table table-sm table-striped table-dark align-middle"
      >
        <thead>
          <tr>
            <th class="sortable" @click="setSort('id')">
              ID <span class="sort-indicator">{{ sortIndicator('id') }}</span>
            </th>
            <th class="sortable" @click="setSort('ean')">
              EAN <span class="sort-indicator">{{ sortIndicator('ean') }}</span>
            </th>
            <th class="sortable" @click="setSort('box')">
              Box <span class="sort-indicator">{{ sortIndicator('box') }}</span>
            </th>
            <th class="sortable" @click="setSort('createdAt')">
              Когда
              <span class="sort-indicator">
                {{ sortIndicator('createdAt') }}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in scansView" :key="row.id">
            <td>{{ row.id }}</td>
            <td>{{ row.ean }}</td>
            <td>{{ row.box }}</td>
            <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-muted">
        Под текущим фильтром в истории нет записей.
      </p>
    </section>
  </div>
</template>

<style scoped>
.container {
  color: white;
}
.sortable {
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.sort-indicator {
  font-size: 0.75rem;
  margin-left: 4px;
}
</style>
