<script setup>
import { ref, onMounted, computed } from 'vue'
import { openDB } from 'idb'

// ---- IndexedDB настройки ----
const DB_NAME = 'scanner-db'
const DB_VERSION = 2
const STORE_SCANS = 'scans'
const STORE_SESSION = 'session_scans'

// открываем / создаём БД
const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db, oldVersion) {
    // основная таблица со всеми сканами
    if (!db.objectStoreNames.contains(STORE_SCANS)) {
      const store = db.createObjectStore(STORE_SCANS, {
        keyPath: 'id',
        autoIncrement: true,
      })
      store.createIndex('box', 'box')
      store.createIndex('ean', 'ean')
      store.createIndex('box_ean', ['box', 'ean'], { unique: true })
    }

    // таблица для текущей "сессии"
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

// ---- реактивное состояние ----

// список только текущей сессии
const sessionScans = ref([])
// список всей истории (STORE_SCANS)
const scans = ref([])

// сообщение пользователю (ошибка / инфо)
const message = ref('')
const messageType = ref('') // 'error' | 'info' | ''

// свёрнута ли таблица текущей сессии
const sessionCollapsed = ref(false)

// фильтры
const filterBox = ref('')
const filterEan = ref('')

// сортировка
const sortBy = ref('createdAt') // 'createdAt' | 'box' | 'ean'
const sortDir = ref('desc')     // 'asc' | 'desc'

// загрузка данных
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

// очистить только СЕССИЮ (НЕ всю историю)
const clearSession = async () => {
  if (!confirm('Очистить данные текущей сессии? История не тронется.')) return
  const db = await dbPromise
  await db.clear(STORE_SESSION)
  sessionScans.value = []
  showMessage('Сессионные данные очищены.', 'info')
}

// --- фильтрация + сортировка ---

const applyFilterAndSort = (itemsRef) =>
  computed(() => {
    const items = itemsRef.value ?? []

    // фильтрация
    const filtered = items.filter((row) => {
      const boxOk = filterBox.value
        ? row.box?.toLowerCase().includes(filterBox.value.toLowerCase())
        : true
      const eanOk = filterEan.value
        ? row.ean?.toLowerCase().includes(filterEan.value.toLowerCase())
        : true
      return boxOk && eanOk
    })

    // сортировка
    const dir = sortDir.value === 'asc' ? 1 : -1

    return [...filtered].sort((a, b) => {
      let av
      let bv

      if (sortBy.value === 'createdAt') {
        av = new Date(a.createdAt).getTime()
        bv = new Date(b.createdAt).getTime()
      } else if (sortBy.value === 'box') {
        av = (a.box || '').toString().toLowerCase()
        bv = (b.box || '').toString().toLowerCase()
      } else {
        // 'ean'
        av = (a.ean || '').toString().toLowerCase()
        bv = (b.ean || '').toString().toLowerCase()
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

    <!-- Панель фильтрации и сортировки -->
    <section class="mb-4">
      <h2 class="h5 mb-2">Фильтр и сортировка</h2>
      <div class="row g-2 align-items-end">
        <div class="col-sm-4">
          <label class="form-label">Фильтр по Box</label>
          <input
            v-model="filterBox"
            type="text"
            class="form-control"
            placeholder="Например: BOX-123"
          />
        </div>
        <div class="col-sm-4">
          <label class="form-label">Фильтр по EAN</label>
          <input
            v-model="filterEan"
            type="text"
            class="form-control"
            placeholder="Например: 1234567890123"
          />
        </div>
        <div class="col-sm-2">
          <label class="form-label">Сортировать по</label>
          <select v-model="sortBy" class="form-select">
            <option value="createdAt">Времени</option>
            <option value="box">Box</option>
            <option value="ean">EAN</option>
          </select>
        </div>
        <div class="col-sm-2">
          <label class="form-label">Направление</label>
          <select v-model="sortDir" class="form-select">
            <option value="asc">По возрастанию</option>
            <option value="desc">По убыванию</option>
          </select>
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
              <th>#</th>
              <th>EAN</th>
              <th>Box</th>
              <th>Когда</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in sessionScansView" :key="row.id">
              <td>{{ index + 1 }}</td>
              <td>{{ row.ean }}</td>
              <td>{{ row.box }}</td>
              <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="text-muted">
          Под текущими фильтрами в этой сессии нет записей.
        </p>
      </div>
    </section>

    <hr />

    <!-- Вся история (STORE_SCANS) -->
    <section class="mb-4">
      <h2 class="h4 mb-2">Вся история (scans)</h2>

      <table
        v-if="scansView.length"
        class="table table-sm table-striped table-dark align-middle"
      >
        <thead>
          <tr>
            <th>#</th>
            <th>EAN</th>
            <th>Box</th>
            <th>Когда</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in scansView" :key="row.id">
            <td>{{ index + 1 }}</td>
            <td>{{ row.ean }}</td>
            <td>{{ row.box }}</td>
            <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-muted">
        Под текущими фильтрами в истории нет записей.
      </p>
    </section>
  </div>
</template>

<style scoped>
.container {
  color: white;
}
</style>
