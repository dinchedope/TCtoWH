<script setup>
import { ref, onMounted } from 'vue'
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

// загружаем сессионные строки при старте
const loadSessionScans = async () => {
  const db = await dbPromise
  sessionScans.value = await db.getAll(STORE_SESSION)
}

// загружаем всю историю при старте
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
          v-if="sessionScans.length"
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
            <tr v-for="(row, index) in sessionScans" :key="row.id">
              <td>{{ index + 1 }}</td>
              <td>{{ row.ean }}</td>
              <td>{{ row.box }}</td>
              <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="text-muted">В этой сессии пока ничего не добавлено.</p>
      </div>
    </section>

    <hr />

    <!-- Вся история (STORE_SCANS) -->
    <section class="mb-4">
      <h2 class="h4 mb-2">Вся история (scans)</h2>

      <table
        v-if="scans.length"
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
          <tr v-for="(row, index) in scans" :key="row.id">
            <td>{{ index + 1 }}</td>
            <td>{{ row.ean }}</td>
            <td>{{ row.box }}</td>
            <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-muted">История пуста.</p>
    </section>
  </div>
</template>

<style scoped>
.container {
  color: white;
}
</style>
