<script setup>
import { ref, onMounted, computed } from 'vue'
import { openDB } from 'idb'

// --- IndexedDB настройка ---
const DB_NAME = 'scanner-db'
const DB_VERSION = 1
const STORE_NAME = 'scans'

// открываем/создаём БД
const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) {
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      const store = db.createObjectStore(STORE_NAME, {
        keyPath: 'id',
        autoIncrement: true,
      })
      store.createIndex('box', 'box')
      store.createIndex('ean', 'ean')
    }
  },
})

// --- реактивные штуки ---
const scan1 = ref('') // EAN
const scan2 = ref('') // Box

const firstInput = ref(null)
const secondInput = ref(null)

const scans = ref([]) // все записи из IndexedDB

// грузим всё из БД при старте
const loadScans = async () => {
  const db = await dbPromise
  scans.value = await db.getAll(STORE_NAME)
}

onMounted(async () => {
  await loadScans()
  firstInput.value?.focus()
})

// группировка: box -> массив ean'ов
const boxes = computed(() => {
  const map = new Map()
  for (const row of scans.value) {
    if (!map.has(row.box)) {
      map.set(row.box, [])
    }
    map.get(row.box).push(row.ean)
  }
  // превращаем Map в массив, удобный для v-for
  return Array.from(map.entries()).map(([box, eans]) => ({ box, eans }))
})

const focusSecond = () => {
  secondInput.value?.focus()
}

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

  const id = await db.add(STORE_NAME, record)
  scans.value.push({ ...record, id }) // обновляем локальное состояние

  console.log('scan1 =', ean)
  console.log('scan2 =', box)

  scan1.value = ''
  scan2.value = ''
  firstInput.value?.focus()
}

const clearAll = async () => {
  if (!confirm('Точно удалить все записи?')) return
  const db = await dbPromise
  await db.clear(STORE_NAME)
  scans.value = []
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

    <button class="btn btn-primary me-2" @click="handleDone">
      Confirm
    </button>
    <button class="btn btn-outline-danger btn-sm" @click="clearAll" :disabled="!scans.length">
      Очистить всё
    </button>

    <hr />

    <!-- Выводим данные: box -> список EAN -->
    <div v-if="boxes.length">
      <h2 class="h4 mb-3">Содержимое коробок</h2>
      <div v-for="box in boxes" :key="box.box" class="mb-3">
        <div class="box-title">Box: {{ box.box }}</div>
        <ul class="mb-1">
          <li v-for="ean in box.eans" :key="ean">{{ ean }}</li>
        </ul>
      </div>
    </div>
    <p v-else class="text-muted mt-3">Пока нет ни одной записи.</p>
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
.box-title {
  font-weight: bold;
}
</style>
