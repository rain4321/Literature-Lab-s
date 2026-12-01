/* ============================================================
   storage.js — 本机 IndexedDB 存储
   数据不出本机：论文原文件、解析文本、抽取结果都只存在浏览器里。
   ============================================================ */

const DB_NAME = 'literature-lab'
const DB_VERSION = 1
const S_ANALYSES = 'analyses'
const S_DOCS = 'docs'
const S_FILES = 'files'

let dbPromise = null

function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(S_ANALYSES)) db.createObjectStore(S_ANALYSES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(S_DOCS)) db.createObjectStore(S_DOCS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(S_FILES)) db.createObjectStore(S_FILES, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

async function tx(store, mode, fn) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const s = t.objectStore(store)
    let result
    try {
      result = fn(s)
    } catch (e) {
      reject(e)
      return
    }
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

export async function listAnalyses() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_ANALYSES, 'readonly')
    const req = t.objectStore(S_ANALYSES).getAll()
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => b.createdAt - a.createdAt)
      resolve(rows.map((r) => ({ ...r, doc: undefined })))
    }
    req.onerror = () => reject(req.error)
  })
}

export async function getAnalysis(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_ANALYSES, 'readonly')
    const req = t.objectStore(S_ANALYSES).get(id)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error)
  })
}

export async function saveAnalysis(record) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_ANALYSES, 'readwrite')
    t.objectStore(S_ANALYSES).put(record)
    t.oncomplete = () => resolve(true)
    t.onerror = () => reject(t.error)
  })
}

export async function deleteAnalysis(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction([S_ANALYSES, S_DOCS, S_FILES], 'readwrite')
    t.objectStore(S_ANALYSES).delete(id)
    t.objectStore(S_DOCS).delete(id)
    t.objectStore(S_FILES).delete(id)
    t.oncomplete = () => resolve(true)
    t.onerror = () => reject(t.error)
  })
}

export async function saveDoc(id, doc) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_DOCS, 'readwrite')
    t.objectStore(S_DOCS).put({ id, ...doc })
    t.oncomplete = () => resolve(true)
    t.onerror = () => reject(t.error)
  })
}

export async function getDoc(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_DOCS, 'readonly')
    const req = t.objectStore(S_DOCS).get(id)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error)
  })
}

export async function saveFile(id, blob) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_FILES, 'readwrite')
    t.objectStore(S_FILES).put({ id, blob, savedAt: Date.now() })
    t.oncomplete = () => resolve(true)
    t.onerror = () => reject(t.error)
  })
}

export async function getFile(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(S_FILES, 'readonly')
    const req = t.objectStore(S_FILES).get(id)
    req.onsuccess = () => resolve(req.result?.blob || null)
    req.onerror = () => reject(req.error)
  })
}

export async function storageEstimate() {
  try {
    if (navigator.storage?.estimate) {
      const { usage, quota } = await navigator.storage.estimate()
      return { usage, quota }
    }
  } catch (_) {}
  return null
}
