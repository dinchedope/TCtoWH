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
      // уникальный индекс для пары (box, ean)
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
const scan1 = ref('') // EAN
const scan2 = ref('') // Box

const firstInput = ref(null)
const secondInput = ref(null)

// список только текущей сессии
const sessionScans = ref([])

// сообщение пользователю (ошибка / инфо)
const message = ref('')
const messageType = ref('') // 'error' | 'info' | ''

// загружаем сессионные строки при старте
const loadSessionScans = async () => {
  const db = await dbPromise
  sessionScans.value = await db.getAll(STORE_SESSION)
}

onMounted(async () => {
  await loadSessionScans()
  firstInput.value?.focus()
})

const focusSecond = () => {
  secondInput.value?.focus()
}

const showMessage = (text, type = 'info') => {
  message.value = text
  messageType.value = type
}

// основное действие: добавить запись
const handleDone = async () => {
  const ean = scan1.value.trim()
  const box = scan2.value.trim()
  if (!ean || !box) return

  const db = await dbPromise

  const record = {
    ean,
    box,
    createdAt: new Date().toISOString(),
  }

  try {
    // 1) Пытаемся добавить в основную таблицу (история)
    // здесь сработает уникальный индекс и кинет ошибку на дубль
    const id = await db.add(STORE_SCANS, record)

    // 2) Если всё хорошо — добавляем в сессионную таблицу
    const sessionId = await db.add(STORE_SESSION, record)

    // 3) Обновляем локальное состояние (только сессия)
    sessionScans.value.push({ ...record, id: sessionId })

    showMessage(`Добавлено: EAN ${ean} → Box ${box}`, 'info')

    // очистка полей и фокус
    scan1.value = ''
    scan2.value = ''
    firstInput.value?.focus()
  } catch (e) {
    // если был дубль по (box, ean)
    if (e.name === 'ConstraintError') {
      showMessage(
        `Дубликат: такая пара EAN (${ean}) уже существует в Box ${box}.`,
        'error',
      )
    } else {
      console.error(e)
      showMessage('Ошибка при сохранении в базу.', 'error')
    }
  }
}

// очистить только СЕССИЮ (не всю историю!)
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
    <h1 class="mb-3">Сканер-форма</h1>

    <div class="field-wrapper">
      <p>EAN</p>
      <input
        ref="firstInput"
        v-model="scan1"
        type="text"
        class="form-control mb-3"
        placeholder="EAN"
        autocomplete="off"
        @keyup.enter="focusSecond"
      />
    </div>

    <div class="field-wrapper">
      <p>Box</p>
      <input
        ref="secondInput"
        v-model="scan2"
        type="text"
        class="form-control mb-3"
        placeholder="Box"
        autocomplete="off"
        @keyup.enter="handleDone"
      />
    </div>

    <pre class="mt-3">
EAN: {{ scan1 }}
Box number: {{ scan2 }}
    </pre>

    <div class="mb-3">
      <button class="btn btn-primary me-2" @click="handleDone">
        Confirm
      </button>
      <button
        class="btn btn-outline-danger btn-sm"
        @click="clearSession"
        :disabled="!sessionScans.length"
      >
        Очистить текущую сессию
      </button>
    </div>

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

    <!-- Список только текущей сессии -->
    <div v-if="sessionScans.length">
      <h2 class="h4 mb-2">Текущая сессия</h2>
      <table class="table table-sm table-striped table-dark align-middle">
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
    </div>
    <p v-else class="text-muted">В этой сессии пока ничего не добавлено.</p>
  </div>
</template>

<style scoped>
.container {
  color: white;
}
.field-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
}
.field-wrapper p {
  font-size: 1.2rem;
  width: 50px;
  font-weight: bold;
}
</style>
