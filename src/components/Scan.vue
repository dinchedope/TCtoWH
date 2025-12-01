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
  upgrade(db) {
    // main store: global history
    if (!db.objectStoreNames.contains(STORE_SCANS)) {
      const scansStore = db.createObjectStore(STORE_SCANS, {
        keyPath: 'id',
        autoIncrement: true,
      })
      scansStore.createIndex('box', 'box')
      scansStore.createIndex('ean', 'ean')
    }

    // session store: only current-session rows, ids come from scans
    if (!db.objectStoreNames.contains(STORE_SESSION)) {
      const sessionStore = db.createObjectStore(STORE_SESSION, {
        keyPath: 'id',
      })
      sessionStore.createIndex('box', 'box')
      sessionStore.createIndex('ean', 'ean')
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

// sorting
const sortBy = ref(null) // null | 'id' | 'box' | 'ean' | 'createdAt'
const sortDir = ref('desc') // 'asc' | 'desc'

// global delete by ID
const deleteId = ref('')

// --- load session data on mount ---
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

// --- add record (main + session) ---
const handleDone = async () => {
  const ean = scan1.value.trim()
  const box = scan2.value.trim()
  if (!ean || !box) {
    showMessage('EAN and Box are required to add a record.', 'error')
    return
  }

  const db = await dbPromise

  const recordBase = {
    ean,
    box,
    createdAt: new Date().toISOString(),
  }

  try {
    // 1) add to main history store - id is auto-incremented here
    const newId = await db.add(STORE_SCANS, recordBase)

    // 2) use the same id for the session store
    const fullRecord = { ...recordBase, id: newId }
    await db.add(STORE_SESSION, fullRecord)

    // 3) update local session state
    sessionScans.value.push(fullRecord)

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

// --- delete record globally by ID (independent of session view) ---
const deleteById = async () => {
  const raw = deleteId.value
  const idNum = Number(raw)

  if (!raw || Number.isNaN(idNum) || idNum <= 0) {
    showMessage('Enter a valid numeric ID.', 'error')
    return
  }

  const db = await dbPromise

  try {
    // check if anything exists to delete
    const scan = await db.get(STORE_SCANS, idNum)
    const session = await db.get(STORE_SESSION, idNum)

    if (!scan && !session) {
      showMessage(`No record found with ID ${idNum}.`, 'error')
      return
    }

    await Promise.all([
      db.delete(STORE_SCANS, idNum),
      db.delete(STORE_SESSION, idNum),
    ])

    // update local session list
    sessionScans.value = sessionScans.value.filter((row) => row.id !== idNum)

    showMessage(`Record ${idNum} deleted globally.`, 'info')
    deleteId.value = ''
  } catch (e) {
    console.error(e)
    showMessage('Failed to delete record by ID.', 'error')
  }
}

// --- delete a specific row (by ID) from BOTH stores (used in table row) ---
const deleteRecord = async (id) => {
  const db = await dbPromise

  try {
    await Promise.all([
      db.delete(STORE_SCANS, id),
      db.delete(STORE_SESSION, id),
    ])

    sessionScans.value = sessionScans.value.filter((row) => row.id !== id)

    showMessage(`Record ${id} deleted.`, 'info')
  } catch (e) {
    console.error(e)
    showMessage('Failed to delete record.', 'error')
  }
}

// --- clear only the session (keep history) ---
const clearSession = async () => {
  if (!confirm('Clear current session data? History will stay untouched.')) return
  const db = await dbPromise
  await db.clear(STORE_SESSION)
  sessionScans.value = []
  showMessage('Session data cleared.', 'info')
}

// --- sorting helpers ---
const setSort = (field) => {
  if (sortBy.value === field) {
    sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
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

    if (!sortBy.value) {
      return items
    }

    const dir = sortDir.value === 'asc' ? 1 : -1

    return [...items].sort((a, b) => {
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

    <div class="d-flex flex-wrap gap-2 mb-3">
      <button class="btn btn-primary" @click="handleDone">
        Add
      </button>
      <button
        class="btn btn-outline-danger btn-sm ms-auto"
        @click="clearSession"
        :disabled="!sessionScans.length"
      >
        Clear current session
      </button>
    </div>

    <!-- Global delete by ID -->
    <div class="card bg-dark border-secondary mb-3 p-3">
      <h2 class="h6 mb-2">Delete record by ID (global)</h2>
      <div class="d-flex gap-2 align-items-center">
        <input
          v-model="deleteId"
          type="number"
          min="1"
          class="form-control"
          placeholder="Record ID"
        />
        <button class="btn btn-outline-danger" @click="deleteById">
          Delete
        </button>
      </div>
      <small class="text-muted">
        This removes the record from both history (scans) and current session (if present).
      </small>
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
              EAN <span class="sort-indicator">{{ sortIndicator('ean') }}</span>
            </th>
            <th class="sortable" @click="setSort('box')">
              Box <span class="sort-indicator">{{ sortIndicator('box') }}</span>
            </th>
            <th class="sortable" @click="setSort('createdAt')">
              When
              <span class="sort-indicator">
                {{ sortIndicator('createdAt') }}
              </span>
            </th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in sessionScansView" :key="row.id">
            <td>{{ row.id }}</td>
            <td>{{ row.ean }}</td>
            <td>{{ row.box }}</td>
            <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
            <td>
              <button
                class="btn btn-sm btn-outline-danger"
                @click="deleteRecord(row.id)"
              >
                Delete
              </button>
            </td>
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
.sortable {
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.card {
  border-radius: 0.75rem;
}
</style>
