/**
 * Local Relational Database Engine (IndexedDB + In-Memory Cache)
 * Implements all 9 Olist Brazilian E-Commerce tables with PK/FK schema metadata,
 * referential integrity checks, reactive change notifications, and JSON/CSV export.
 */

window.OlistDB = (function () {
  const DB_NAME = 'OlistEcommerceDB';
  const DB_VERSION = 2;
  const CUSTOM_STORE = '_custom_tables';
  const BASE_TABLE_NAMES = [
    'customers',
    'sellers',
    'product_category_translation',
    'products',
    'orders',
    'order_items',
    'order_payments',
    'order_reviews',
    'geolocation'
  ];
  let TABLE_NAMES = [...BASE_TABLE_NAMES];

  const SCHEMA = {
    customers: {
      label: 'customers',
      pk: ['customer_id'],
      fks: [],
      columns: [
        { name: 'customer_id', type: 'string', pk: true },
        { name: 'customer_unique_id', type: 'string' },
        { name: 'customer_zip_code_prefix', type: 'string' },
        { name: 'customer_city', type: 'string' },
        { name: 'customer_state', type: 'string' },
        { name: 'customer_name', type: 'string' }
      ],
      description: 'Customer accounts and Brazilian city/state/ZIP prefix.'
    },
    sellers: {
      label: 'sellers',
      pk: ['seller_id'],
      fks: [],
      columns: [
        { name: 'seller_id', type: 'string', pk: true },
        { name: 'seller_zip_code_prefix', type: 'string' },
        { name: 'seller_city', type: 'string' },
        { name: 'seller_state', type: 'string' },
        { name: 'seller_name', type: 'string' }
      ],
      description: 'Marketplace sellers operating across Brazil.'
    },
    product_category_translation: {
      label: 'product_category_translation',
      pk: ['product_category_name'],
      fks: [],
      columns: [
        { name: 'product_category_name', type: 'string', pk: true },
        { name: 'product_category_name_english', type: 'string' }
      ],
      description: 'Portuguese-to-English lookup dictionary for Olist categories.'
    },
    products: {
      label: 'products',
      pk: ['product_id'],
      fks: [
        { column: 'product_category_name', refTable: 'product_category_translation', refColumn: 'product_category_name' }
      ],
      columns: [
        { name: 'product_id', type: 'string', pk: true },
        { name: 'product_category_name', type: 'string', fk: 'product_category_translation.product_category_name' },
        { name: 'product_name_lenght', type: 'number' },
        { name: 'product_description_lenght', type: 'number' },
        { name: 'product_photos_qty', type: 'number' },
        { name: 'product_weight_g', type: 'number' },
        { name: 'product_length_cm', type: 'number' },
        { name: 'product_height_cm', type: 'number' },
        { name: 'product_width_cm', type: 'number' },
        { name: 'title', type: 'string' },
        { name: 'price_brl', type: 'number' },
        { name: 'stock_qty', type: 'number' }
      ],
      description: 'Product catalog with physical dimensions, weights, and category FK.'
    },
    orders: {
      label: 'orders',
      pk: ['order_id'],
      fks: [{ column: 'customer_id', refTable: 'customers', refColumn: 'customer_id' }],
      columns: [
        { name: 'order_id', type: 'string', pk: true },
        { name: 'customer_id', type: 'string', fk: 'customers.customer_id' },
        { name: 'order_status', type: 'string' },
        { name: 'order_purchase_timestamp', type: 'datetime' },
        { name: 'order_approved_at', type: 'datetime' },
        { name: 'order_delivered_carrier_date', type: 'datetime' },
        { name: 'order_delivered_customer_date', type: 'datetime' },
        { name: 'order_estimated_delivery_date', type: 'datetime' }
      ],
      description: 'Core order lifecycle timestamps, delivery SLA, and status.'
    },
    order_items: {
      label: 'order_items',
      pk: ['order_id', 'order_item_id'],
      fks: [
        { column: 'order_id', refTable: 'orders', refColumn: 'order_id' },
        { column: 'product_id', refTable: 'products', refColumn: 'product_id' },
        { column: 'seller_id', refTable: 'sellers', refColumn: 'seller_id' }
      ],
      columns: [
        { name: 'order_id', type: 'string', pk: true, fk: 'orders.order_id' },
        { name: 'order_item_id', type: 'number', pk: true },
        { name: 'product_id', type: 'string', fk: 'products.product_id' },
        { name: 'seller_id', type: 'string', fk: 'sellers.seller_id' },
        { name: 'shipping_limit_date', type: 'datetime' },
        { name: 'price', type: 'number' },
        { name: 'freight_value', type: 'number' }
      ],
      description: 'Line items per order linking products, sellers, price, and freight.'
    },
    order_payments: {
      label: 'order_payments',
      pk: ['order_id', 'payment_sequential'],
      fks: [{ column: 'order_id', refTable: 'orders', refColumn: 'order_id' }],
      columns: [
        { name: 'order_id', type: 'string', pk: true, fk: 'orders.order_id' },
        { name: 'payment_sequential', type: 'number', pk: true },
        { name: 'payment_type', type: 'string' },
        { name: 'payment_installments', type: 'number' },
        { name: 'payment_value', type: 'number' }
      ],
      description: 'Payment methods (credit_card, boleto, voucher, debit_card) & installments.'
    },
    order_reviews: {
      label: 'order_reviews',
      pk: ['review_id'],
      fks: [{ column: 'order_id', refTable: 'orders', refColumn: 'order_id' }],
      columns: [
        { name: 'review_id', type: 'string', pk: true },
        { name: 'order_id', type: 'string', fk: 'orders.order_id' },
        { name: 'review_score', type: 'number' },
        { name: 'review_comment_title', type: 'string' },
        { name: 'review_comment_message', type: 'string' },
        { name: 'review_creation_date', type: 'datetime' },
        { name: 'review_answer_timestamp', type: 'datetime' }
      ],
      description: '1-5 star customer ratings and Portuguese review comments.'
    },
    geolocation: {
      label: 'geolocation',
      pk: ['geolocation_zip_code_prefix'],
      fks: [],
      columns: [
        { name: 'geolocation_zip_code_prefix', type: 'string', pk: true },
        { name: 'geolocation_lat', type: 'number' },
        { name: 'geolocation_lng', type: 'number' },
        { name: 'geolocation_city', type: 'string' },
        { name: 'geolocation_state', type: 'string' }
      ],
      description: 'Brazilian ZIP prefix latitude/longitude coordinates.'
    }
  };

  let idb = null;
  let memoryTables = {};
  let storageMode = 'IndexedDB';
  const listeners = new Set();

  function notify(eventDetail) {
    listeners.forEach((fn) => {
      try {
        fn(eventDetail);
      } catch (err) {
        console.error('OlistDB listener error:', err);
      }
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getRowKey(tableName, row) {
    const pkCols = SCHEMA[tableName].pk;
    return pkCols.map((col) => String(row[col] ?? '')).join('::');
  }

  function openIndexedDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        BASE_TABLE_NAMES.forEach((t) => {
          if (!db.objectStoreNames.contains(t)) {
            db.createObjectStore(t, { keyPath: '_pk' });
          }
        });
        if (!db.objectStoreNames.contains(CUSTOM_STORE)) {
          db.createObjectStore(CUSTOM_STORE, { keyPath: 'tableName' });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e.target.error || new Error('IndexedDB open failed'));
    });
  }

  function readAllFromStore(storeName) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []).map((r) => {
          const copy = { ...r };
          delete copy._pk;
          return copy;
        });
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  }

  function writeTableToStore(tableName, rows) {
    if (!idb) return Promise.resolve();
    if (!BASE_TABLE_NAMES.includes(tableName)) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(CUSTOM_STORE, 'readwrite');
        tx.objectStore(CUSTOM_STORE).put({
          tableName,
          schema: SCHEMA[tableName],
          rows
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(tableName, 'readwrite');
      const store = tx.objectStore(tableName);
      store.clear();
      rows.forEach((row, idx) => {
        const key = getRowKey(tableName, row) || `row_${idx}`;
        store.put({ ...row, _pk: key });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function readCustomTablesFromIDB() {
    if (!idb || !idb.objectStoreNames.contains(CUSTOM_STORE)) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(CUSTOM_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function init() {
    try {
      idb = await openIndexedDB();
      storageMode = 'IndexedDB (Local)';
      const loaded = {};
      let totalRows = 0;

      for (const name of BASE_TABLE_NAMES) {
        const rows = await readAllFromStore(name);
        loaded[name] = rows;
        totalRows += rows.length;
      }

      if (totalRows === 0) {
        await resetToSeed(false);
      } else {
        memoryTables = loaded;
      }

      // Restore user-created SQL tables
      const customEntries = await readCustomTablesFromIDB();
      customEntries.forEach((entry) => {
        if (entry.tableName && entry.schema) {
          SCHEMA[entry.tableName] = entry.schema;
          if (!TABLE_NAMES.includes(entry.tableName)) TABLE_NAMES.push(entry.tableName);
          memoryTables[entry.tableName] = entry.rows || [];
        }
      });
    } catch (err) {
      console.warn('IndexedDB unavailable, falling back to in-memory local store:', err);
      storageMode = 'Memory (Session Fallback)';
      const seed = window.OlistSeed.generate();
      memoryTables = seed;
    }
    notify({ type: 'init' });
    return getStats();
  }

  async function resetToSeed(emit = true) {
    // Remove custom tables on full reset
    TABLE_NAMES.forEach((t) => {
      if (!BASE_TABLE_NAMES.includes(t)) {
        delete SCHEMA[t];
      }
    });
    TABLE_NAMES = [...BASE_TABLE_NAMES];

    const seed = window.OlistSeed.generate();
    memoryTables = seed;
    if (idb) {
      for (const name of BASE_TABLE_NAMES) {
        await writeTableToStore(name, seed[name] || []);
      }
      if (idb.objectStoreNames.contains(CUSTOM_STORE)) {
        await new Promise((resolve, reject) => {
          const tx = idb.transaction(CUSTOM_STORE, 'readwrite');
          tx.objectStore(CUSTOM_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      }
    }
    if (emit) notify({ type: 'reset' });
    return getStats();
  }

  function getTable(tableName) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    return memoryTables[tableName] || [];
  }

  function getAllTables() {
    return memoryTables;
  }

  function getSchema(tableName) {
    return tableName ? SCHEMA[tableName] : SCHEMA;
  }

  function getTableNames() {
    return [...TABLE_NAMES];
  }

  function getStorageMode() {
    return storageMode;
  }

  function getStats() {
    const counts = {};
    let total = 0;
    TABLE_NAMES.forEach((t) => {
      counts[t] = (memoryTables[t] || []).length;
      total += counts[t];
    });
    return { counts, totalRows: total, storageMode };
  }

  function coerceRowTypes(tableName, row) {
    const schema = SCHEMA[tableName];
    const clean = { ...row };
    schema.columns.forEach((col) => {
      if (clean[col.name] !== undefined && clean[col.name] !== '' && col.type === 'number') {
        const n = Number(clean[col.name]);
        if (!Number.isNaN(n)) clean[col.name] = n;
      }
    });
    return clean;
  }

  function validateForeignKeys(tableName, row) {
    const fks = SCHEMA[tableName].fks || [];
    for (const fk of fks) {
      const val = row[fk.column];
      if (val === undefined || val === null || val === '') continue;
      const refRows = getTable(fk.refTable);
      const exists = refRows.some((r) => String(r[fk.refColumn]) === String(val));
      if (!exists) {
        throw new Error(
          `Foreign Key violation on ${tableName}.${fk.column}: "${val}" does not exist in ${fk.refTable}.${fk.refColumn}`
        );
      }
    }
  }

  function validatePrimaryKeyUnique(tableName, row) {
    const pkCols = SCHEMA[tableName].pk;
    for (const col of pkCols) {
      if (row[col] === undefined || row[col] === null || String(row[col]).trim() === '') {
        throw new Error(`Primary Key violation: "${tableName}.${col}" cannot be empty`);
      }
    }
    const newKey = getRowKey(tableName, row);
    const duplicate = getTable(tableName).some((r) => getRowKey(tableName, r) === newKey);
    if (duplicate) {
      throw new Error(`Primary Key violation: duplicate key (${newKey}) in "${tableName}"`);
    }
  }

  async function insertRow(tableName, rawRow, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const row = coerceRowTypes(tableName, rawRow);
    validatePrimaryKeyUnique(tableName, row);
    if (!options.skipFKCheck) {
      validateForeignKeys(tableName, row);
    }
    memoryTables[tableName] = [...getTable(tableName), row];
    await writeTableToStore(tableName, memoryTables[tableName]);
    if (!options.silent) notify({ type: 'insert', table: tableName, row });
    return row;
  }

  async function updateRows(tableName, predicateFn, updaterFn, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const rows = getTable(tableName);
    let updatedCount = 0;
    const nextRows = rows.map((row) => {
      if (predicateFn(row)) {
        updatedCount++;
        return coerceRowTypes(tableName, updaterFn({ ...row }));
      }
      return row;
    });
    if (updatedCount > 0) {
      memoryTables[tableName] = nextRows;
      await writeTableToStore(tableName, nextRows);
      if (!options.silent) notify({ type: 'update', table: tableName, count: updatedCount });
    }
    return updatedCount;
  }

  async function deleteRows(tableName, predicateFn, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const rows = getTable(tableName);
    const toDelete = rows.filter(predicateFn);
    if (toDelete.length === 0) return 0;

    // Check incoming foreign key references unless skipped
    if (!options.skipFKCheck) {
      for (const otherTable of TABLE_NAMES) {
        const fks = SCHEMA[otherTable].fks || [];
        for (const fk of fks) {
          if (fk.refTable === tableName) {
            const otherRows = getTable(otherTable);
            for (const delRow of toDelete) {
              const refVal = String(delRow[fk.refColumn]);
              const isReferenced = otherRows.some((r) => String(r[fk.column]) === refVal);
              if (isReferenced) {
                throw new Error(
                  `Referential Integrity violation: cannot delete ${tableName}.${fk.refColumn}="${refVal}" because it is referenced by ${otherTable}.${fk.column}`
                );
              }
            }
          }
        }
      }
    }

    const remaining = rows.filter((r) => !predicateFn(r));
    memoryTables[tableName] = remaining;
    await writeTableToStore(tableName, remaining);
    if (!options.silent) notify({ type: 'delete', table: tableName, count: toDelete.length });
    return toDelete.length;
  }

  async function replaceTable(tableName, rows) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const coerced = rows.map((r) => coerceRowTypes(tableName, r));
    memoryTables[tableName] = coerced;
    await writeTableToStore(tableName, coerced);
    notify({ type: 'replace', table: tableName, count: coerced.length });
    return coerced.length;
  }

  async function createTable(tableName, schemaDef, ifNotExists = false) {
    const cleanName = tableName.trim();
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(cleanName)) {
      throw new Error(`Invalid table name "${cleanName}"`);
    }
    if (SCHEMA[cleanName]) {
      if (ifNotExists) return false;
      throw new Error(`Table "${cleanName}" already exists`);
    }
    SCHEMA[cleanName] = {
      label: cleanName,
      pk: schemaDef.pk && schemaDef.pk.length > 0 ? schemaDef.pk : [schemaDef.columns[0].name],
      fks: schemaDef.fks || [],
      columns: schemaDef.columns,
      description: schemaDef.description || 'User-created SQL table',
      isCustom: true
    };
    TABLE_NAMES.push(cleanName);
    memoryTables[cleanName] = [];
    await writeTableToStore(cleanName, []);
    notify({ type: 'create_table', table: cleanName });
    return true;
  }

  async function dropTable(tableName, ifExists = false) {
    const cleanName = tableName.trim();
    if (!SCHEMA[cleanName]) {
      if (ifExists) return false;
      throw new Error(`Unknown table "${cleanName}"`);
    }
    if (BASE_TABLE_NAMES.includes(cleanName)) {
      throw new Error(`Core Olist table "${cleanName}" is protected. You can drop any custom table created with CREATE TABLE.`);
    }
    delete SCHEMA[cleanName];
    delete memoryTables[cleanName];
    TABLE_NAMES = TABLE_NAMES.filter((t) => t !== cleanName);
    if (idb && idb.objectStoreNames.contains(CUSTOM_STORE)) {
      await new Promise((resolve, reject) => {
        const tx = idb.transaction(CUSTOM_STORE, 'readwrite');
        tx.objectStore(CUSTOM_STORE).delete(cleanName);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    notify({ type: 'drop_table', table: cleanName });
    return true;
  }

  function exportTableCSV(tableName, rowsOverride = null) {
    const rows = rowsOverride || getTable(tableName);
    if (!rows || rows.length === 0) return '';
    const cols = Object.keys(rows[0]);
    const escapeCell = (val) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (/[",\n\r]/.test(str)) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };
    const lines = [cols.join(',')];
    for (const r of rows) {
      lines.push(cols.map((c) => escapeCell(r[c])).join(','));
    }
    return lines.join('\n');
  }

  function exportDatabaseJSON() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schema: 'OlistBrazilianEcommerce',
        tables: memoryTables
      },
      null,
      2
    );
  }

  return {
    init,
    resetToSeed,
    subscribe,
    getTable,
    getAllTables,
    getSchema,
    getTableNames,
    getStorageMode,
    getStats,
    insertRow,
    updateRows,
    deleteRows,
    replaceTable,
    createTable,
    dropTable,
    exportTableCSV,
    exportDatabaseJSON
  };
})();
