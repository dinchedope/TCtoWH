<script setup>
import { ref, onMounted, computed } from 'vue'
import { openDB, deleteDB } from 'idb' // includes deleteDB for full reset
import * as XLSX from 'xlsx'

const DB_NAME = 'scanner-db'
const DB_VERSION = 2
const STORE_SCANS = 'scans'
const STORE_SESSION = 'session_scans'

const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) {
    // main store
    if (!db.objectStoreNames.contains(STORE_SCANS)) {
      const scansStore = db.createObjectStore(STORE_SCANS, {
        keyPath: 'id',
        autoIncrement: true,
      })
      scansStore.createIndex('box', 'box')
      scansStore.createIndex('ean', 'ean')
    }

    // session store (custom ids)
    if (!db.objectStoreNames.contains(STORE_SESSION)) {
      const sessionStore = db.createObjectStore(STORE_SESSION, {
        keyPath: 'id',
      })
      sessionStore.createIndex('box', 'box')
      sessionStore.createIndex('ean', 'ean')
    }
  },
})


const resetDatabase = async () => {
  const sure = confirm(
    'Delete the local database completely (scans + session_scans)? This cannot be undone.'
  )
  if (!sure) return

  try {
    // drop entire IndexedDB database
    await deleteDB(DB_NAME, {
      blocked() {
        alert(
          'Database removal was blocked. Another tab with this app may still be open.'
        )
      },
    })

    // reset local state
    sessionScans.value = []
    scans.value = []

    showMessage(
      'Database deleted. It will be recreated on the next page load.',
      'info'
    )

    // force reload to bootstrap a clean DB
    setTimeout(() => {
      window.location.reload()
    }, 500)
  } catch (e) {
    console.error('Failed to delete database', e)
    showMessage('Database removal failed.', 'error')
  }
}


// --- reactive state ---
const sessionScans = ref([]) // raw session records
const scans = ref([])        // raw history records

const message = ref('')
const messageType = ref('') // 'info' | 'error'
const sessionCollapsed = ref(false)

// filter
const filterField = ref('')  // '', 'id', 'box', 'ean', 'createdAt'
const filterValue = ref('')  // search string

// sorting
const sortBy = ref(null)     // null | 'id' | 'box' | 'ean' | 'createdAt'
const sortDir = ref('desc')  // 'asc' | 'desc'

// --- load data from IndexedDB ---
const loadSessionScans = async () => {
  const db = await dbPromise
  sessionScans.value = (await db.getAll(STORE_SESSION)) ?? []
}

const loadScans = async () => {
  const db = await dbPromise
  scans.value = (await db.getAll(STORE_SCANS)) ?? []
}

onMounted(async () => {
  await Promise.all([loadSessionScans(), loadScans()])
})

const showMessage = (text, type = 'info') => {
  message.value = text
  messageType.value = type
}

const clearSession = async () => {
  if (!confirm('Clear current session data? History will stay untouched.')) return
  const db = await dbPromise
  await db.clear(STORE_SESSION)
  sessionScans.value = []
  showMessage('Session data cleared.', 'info')
}

// --- table sorting helpers ---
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

// --- filtering + sorting ---
const applyFilterAndSort = (itemsRef) =>
  computed(() => {
    const items = Array.isArray(itemsRef.value) ? itemsRef.value : []

    const field = filterField.value
    const raw = filterValue.value.trim()
    const q = raw.toLowerCase()

    // filtering
    let filtered = items

    if (field && raw) {
      filtered = items.filter((row) => {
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

    // sorting
    if (!sortBy.value) return filtered

    const dir = sortDir.value === 'asc' ? 1 : -1

    return [...filtered].sort((a, b) => {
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

// --- export entire scan history to Excel ---
const exportScansToExcel = async () => {
  const db = await dbPromise
  const allScans = await db.getAll(STORE_SCANS)

  if (!allScans.length) {
    showMessage('No records available for export.', 'error')
    return
  }

  const data = allScans.map((row) => ({
    ID: row.id,
    EAN: row.ean,
    Box: row.box,
    CreatedAt: row.createdAt
      ? new Date(row.createdAt).toLocaleString()
      : '',
  }))

  const worksheet = XLSX.utils.json_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Scans')

  const wbout = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'array',
  })

  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const datePart = new Date().toISOString().slice(0, 10)
  a.download = `scans-${datePart}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)

  showMessage('Excel file with full scan history saved.', 'info')
}
</script>

<template>
  <div class="container">
    <h1 class="mb-3">Scan Data Overview</h1>

    <!-- Messages -->
    <div v-if="message" class="mb-3">
      <div
        class="alert"
        :class="{
          'alert-danger': messageType === 'error',
          'alert-info': messageType === 'info'
        }"
      >
        {{ message }}
      </div>
    </div>

    <!-- Filter -->
    <section class="mb-4">
      <h2 class="h5 mb-2">Filter</h2>
      <div class="row g-2 align-items-end">
        <div class="col-sm-4">
          <label class="form-label">Filter by</label>
          <select
            v-model="filterField"
            class="form-select"
            @change="filterValue = ''"
          >
            <option value="">No filter</option>
            <option value="id">Record ID</option>
            <option value="box">Box</option>
            <option value="ean">EAN</option>
            <option value="createdAt">Timestamp</option>
          </select>
        </div>
        <div class="col-sm-8">
          <label class="form-label">Filter value</label>
          <input
            v-model="filterValue"
            type="text"
            class="form-control"
            :disabled="!filterField"
            placeholder="Enter value for the selected field"
          />
        </div>
      </div>
    </section>

    <hr />

    <!-- Current session -->
    <section class="mb-4">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <h2 class="h4 mb-0">Current session</h2>
        <div class="d-flex gap-5">
          <button
            class="btn btn-sm btn-outline-danger"
            @click="clearSession"
            :disabled="!sessionScans.length"
          >
            Clear session
          </button>
          <button
            class="btn btn-sm btn-outline-light"
            @click="sessionCollapsed = !sessionCollapsed"
          >
            {{ sessionCollapsed ? 'Show' : 'Hide' }}
          </button>
        </div>
      </div>

      <div v-if="!sessionCollapsed">
        <table
          v-if="sessionScansView && sessionScansView.length"
          class="table table-sm table-striped table-dark align-middle"
        >
          <thead>
            <tr>
              <th>#</th>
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
              <td>{{ index + 1 }}</td>
              <td>{{ row.id }}</td>
              <td>{{ row.ean }}</td>
              <td>{{ row.box }}</td>
              <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="text-muted">
          No records in this session under the current filter.
        </p>
      </div>
    </section>

    <hr />

    <!-- Full history -->
    <section class="mb-4">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <h2 class="h4 mb-0">Full history (scans)</h2>
          <div class="d-flex gap-2">
            <button
              class="btn btn-sm btn-success"
              @click="exportScansToExcel"
              :disabled="!scans.length"
            >
              Download Excel
            </button>
            <button
              class="btn btn-sm btn-outline-danger"
              @click="resetDatabase"
            >
              Reset database
            </button>
          </div>
        </div>

      <table
        v-if="scansView && scansView.length"
        class="table table-sm table-striped table-dark align-middle"
      >
        <thead>
          <tr>
            <th>#</th>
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
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in scansView" :key="row.id">
            <td>{{ index + 1 }}</td>
            <td>{{ row.id }}</td>
            <td>{{ row.ean }}</td>
            <td>{{ row.box }}</td>
            <td>{{ new Date(row.createdAt).toLocaleString() }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-muted">
        No records in history under the current filter.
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
