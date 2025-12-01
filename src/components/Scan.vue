<script setup>
import { ref, onMounted, computed } from 'vue'
import { openDB } from 'idb'

// ---- IndexedDB setup ----
const DB_NAME = 'scanner-db'
const DB_VERSION = 2
const STORE_SCANS = 'scans'
const STORE_SESSION = 'session_scans'

// open / create DB
const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db, oldVersion) {
    // main store with all scans
    if (!db.objectStoreNames.contains(STORE_SCANS)) {
      const store = db.createObjectStore(STORE_SCANS, {
        keyPath: 'id',
        autoIncrement: true,
      })
      store.createIndex('box', 'box')
      store.createIndex('ean', 'ean')
      // unique index for (box, ean)
    }

    // store for current session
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

// ---- reactive state ----
const scan1 = ref('') // EAN
const scan2 = ref('') // Box

const firstInput = ref(null)
const secondInput = ref(null)

// session-only list
const sessionScans = ref([])

// user-facing message (error/info)
const message = ref('')
const messageType = ref('') // 'error' | 'info' | ''

// pre-load session rows on mount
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

// primary action: add a record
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
    // 1) attempt to add to the main store (history)
    // unique index will throw on duplicates
    const id = await db.add(STORE_SCANS, record)

    // 2) add to the session store
    const sessionId = await db.add(STORE_SESSION, record)

    // 3) update local state (session only)
    sessionScans.value.push({ ...record, id: sessionId })

    showMessage(`Added: EAN ${ean} → Box ${box}`, 'info')

    // reset fields and focus
    scan1.value = ''
    scan2.value = ''
    firstInput.value?.focus()
  } catch (e) {

      console.error(e)
      showMessage('Failed to save record.', 'error')
    
  }
}

const sortBy = ref(null) // null | 'id' | 'box' | 'ean' | 'createdAt'
const sortDir = ref('desc') // 'asc' | 'desc'

// clear only the session (keep history)
const clearSession = async () => {
  if (!confirm('Clear current session data? History will stay untouched.')) return
  const db = await dbPromise
  await db.clear(STORE_SESSION)
  sessionScans.value = []
  showMessage('Session data cleared.', 'info')
}

const setSort = (field) => {
  if (sortBy.value === field) {
    // toggle direction
    sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
    // choose a new column, default to desc
    sortBy.value = field
    sortDir.value = 'desc'
  }
}

const sortIndicator = (field) => {
  if (sortBy.value !== field) return ''
  return sortDir.value === 'desc' ? '▼' : '▲'
}

const applyFilterAndSort = (itemsRef) =>
  computed(() => {
    const items = itemsRef.value ?? []
    let result = items
    if (!sortBy.value) {
      // no sorting requested — return as-is (after filtering)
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


// const scansView = applyFilterAndSort(scans)
</script>

<template>
  <div class="container">
    <h1 class="mb-3">Scanner form</h1>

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


    <div class="d-flex justify-content-between mb-3">
      <button class="btn btn-primary me-2" @click="handleDone">
        Confirm
      </button>
      <button
        class="btn btn-outline-danger btn-sm"
        @click="clearSession"
        :disabled="!sessionScans.length"
      >
        Clear current session
      </button>
    </div>

    <!-- User message -->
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

    <!-- Session-only list -->
    <div v-if="sessionScans.length">
      <h2 class="h4 mb-2">Current session</h2>
      <table class="table table-sm table-striped table-dark align-middle">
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
                When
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
    </div>
    <p v-else class="text-muted">This session is empty so far.</p>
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
.sort-indicator {
  font-size: 0.75rem;
  margin-left: 4px;
}
</style>
