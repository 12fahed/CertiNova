import type { DeviceKey, DeviceKeyRecords } from './device-key-store.ts'

const DB_NAME = 'certinova-signing'
const STORE = 'device-keys'

/**
 * Device keys in IndexedDB. CryptoKey objects are stored as they are (structured clone), so a
 * non-extractable private key stays non-extractable.
 */
export function indexedDbKeyRecords(factory: IDBFactory = indexedDB): DeviceKeyRecords {
  let opened: Promise<IDBDatabase> | null = null
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(DB_NAME, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        opened = null
        reject(request.error ?? new Error('IndexedDB did not open'))
      }
    }))

  async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
    const db = await open()
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error ?? request.error ?? new Error('IndexedDB failed'))
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted'))
    })
  }

  return {
    get: (id) => run('readonly', (store) => store.get(id) as IDBRequest<DeviceKey | undefined>),
    put: async (id, key) => void (await run('readwrite', (store) => store.put(key, id))),
    delete: async (id) => void (await run('readwrite', (store) => store.delete(id))),
  }
}
