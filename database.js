// IndexedDB 数据层：数据只保存在当前浏览器中
const BeadDB = (() => {
  const DB_NAME = "bead-inventory-db";
  const DB_VERSION = 1;
  let dbPromise;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("collections")) db.createObjectStore("collections", { keyPath: "id" });
        if (!db.objectStoreNames.contains("colors")) {
          const store = db.createObjectStore("colors", { keyPath: "id" });
          store.createIndex("collectionId", "collectionId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function request(storeName, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let req;
      try { req = action(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || req?.error);
      tx.onabort = () => reject(tx.error || new Error("数据库操作已取消"));
    });
  }

  const all = name => request(name, "readonly", store => store.getAll());
  const put = (name, value) => request(name, "readwrite", store => store.put(value));
  const remove = (name, id) => request(name, "readwrite", store => store.delete(id));
  const clear = name => request(name, "readwrite", store => store.clear());

  return {
    getCollections: () => all("collections"),
    getColors: () => all("colors"),
    saveCollection: value => put("collections", value),
    saveColor: value => put("colors", value),
    deleteCollection: id => remove("collections", id),
    deleteColor: id => remove("colors", id),
    async deleteColorsForCollection(collectionId) {
      const colors = (await all("colors")).filter(c => c.collectionId === collectionId);
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("colors", "readwrite");
        const store = tx.objectStore("colors");
        colors.forEach(c => store.delete(c.id));
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
    },
    async replaceAll(collections, colors) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(["collections", "colors"], "readwrite");
        const cs = tx.objectStore("collections"), bs = tx.objectStore("colors");
        cs.clear(); bs.clear();
        collections.forEach(x => cs.put(x));
        colors.forEach(x => bs.put(x));
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
      });
    }
  };
})();