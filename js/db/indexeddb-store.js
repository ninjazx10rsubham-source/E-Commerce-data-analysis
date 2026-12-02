/**
 * Local Relational Database Engine (SQL-File Driven + IndexedDB Persistence)
 * Initializes schema & data directly from sql/01_schema.sql & sql/02_seed_data.sql
 * via OlistSQL, persists tables/views in IndexedDB, and tracks live SQL history.
 */

window.OlistDB = (function () {
  const DB_NAME = 'OlistEcommerceDB';
  const DB_VERSION = 3;
  const STATE_STORE = '_db_state';
  const BASE_TABLE_NAMES = [
    'geolocation',
    'customers',
    'sellers',
    'product_category_translation',
    'products',
    'orders',
    'order_items',
    'order_payments',
    'order_reviews'
  ];

  const DEFAULT_SCHEMA = {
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
        { name: 'description', type: 'string' },
        { name: 'price_brl', type: 'number' },
        { name: 'stock_qty', type: 'number' },
        { name: 'emoji', type: 'string' },
        { name: 'default_seller_id', type: 'string' }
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

  let SCHEMA = {};
  let TABLE_NAMES = [];
  let memoryTables = {};
  let views = {};
  let sqlLog = [];
  let fkChecksEnabled = true;
  let activeDatabase = 'olist_ecommerce';
  let idb = null;
  let storageMode = 'IndexedDB (Local)';
  let dataSourceMode = 'SQL Files';
  let batchSuspended = false;
  const listeners = new Set();

  function cloneSchema(src) {
    return JSON.parse(JSON.stringify(src));
  }

  function notify(eventDetail) {
    if (batchSuspended) return;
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

  function recordSQL(sql, summary = '') {
    const trimmed = String(sql || '').trim();
    if (!trimmed) return;
    sqlLog.unshift({
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      sql: trimmed,
      summary
    });
    if (sqlLog.length > 250) sqlLog.length = 250;
  }

  function getSQLLog() {
    return [...sqlLog];
  }

  function getRowKey(tableName, row) {
    const pkCols = (SCHEMA[tableName] && SCHEMA[tableName].pk) || [];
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
        if (!db.objectStoreNames.contains(STATE_STORE)) {
          db.createObjectStore(STATE_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e.target.error || new Error('IndexedDB open failed'));
    });
  }

  function persistSnapshotToIDB() {
    if (!idb || batchSuspended) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(STATE_STORE, 'readwrite');
      tx.objectStore(STATE_STORE).put({
        id: 'current',
        activeDatabase,
        dataSourceMode,
        schema: SCHEMA,
        tableNames: TABLE_NAMES,
        tables: memoryTables,
        views,
        sqlLog: sqlLog.slice(0, 100)
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function readSnapshotFromIDB() {
    if (!idb) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(STATE_STORE, 'readonly');
      const req = tx.objectStore(STATE_STORE).get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function runBatch(fn) {
    batchSuspended = true;
    try {
      return await fn();
    } finally {
      batchSuspended = false;
      await persistSnapshotToIDB();
      notify({ type: 'batch' });
    }
  }

  async function loadFromSQLFiles(emit = true) {
    if (typeof fetch !== 'function' || !window.OlistSQL) {
      throw new Error('SQL file fetch unavailable');
    }

    const [schemaRes, seedRes] = await Promise.all([
      fetch('sql/01_schema.sql', { cache: 'no-store' }),
      fetch('sql/02_seed_data.sql', { cache: 'no-store' })
    ]);

    if (!schemaRes.ok || !seedRes.ok) {
      throw new Error('Could not fetch sql/01_schema.sql or sql/02_seed_data.sql');
    }

    const schemaSql = await schemaRes.text();
    const seedSql = await seedRes.text();

    await runBatch(async () => {
      SCHEMA = {};
      TABLE_NAMES = [];
      memoryTables = {};
      views = {};
      sqlLog = [];
      fkChecksEnabled = true;

      await window.OlistSQL.execute(schemaSql, { skipLog: true });
      await window.OlistSQL.execute(seedSql, { skipLog: true });
      dataSourceMode = 'SQL Files (sql/01_schema.sql + sql/02_seed_data.sql)';
      recordSQL('-- Initialized database from sql/01_schema.sql & sql/02_seed_data.sql', 'Bootstrapped from .sql files');
    });

    if (emit) notify({ type: 'reset' });
    return getStats();
  }

  function loadFallbackSeed() {
    SCHEMA = cloneSchema(DEFAULT_SCHEMA);
    TABLE_NAMES = [...BASE_TABLE_NAMES];
    memoryTables = window.OlistSeed.generate();
    views = {};
    dataSourceMode = 'Local Fallback Seed (file:// mode)';
    recordSQL('-- Loaded fallback Olist dataset (open via http:// or GitHub Pages to load sql/*.sql directly)', 'Fallback Seed');
  }

  async function resetToSeed(emit = true) {
    try {
      return await loadFromSQLFiles(emit);
    } catch (err) {
      console.warn('SQL file bootstrap fallback:', err.message);
      loadFallbackSeed();
      await persistSnapshotToIDB();
      if (emit) notify({ type: 'reset' });
      return getStats();
    }
  }

  async function init() {
    try {
      idb = await openIndexedDB();
      storageMode = 'IndexedDB (Local)';
      const saved = await readSnapshotFromIDB();
      if (saved && saved.tables && Array.isArray(saved.tableNames) && saved.tableNames.length > 0) {
        SCHEMA = saved.schema || cloneSchema(DEFAULT_SCHEMA);
        TABLE_NAMES = saved.tableNames;
        memoryTables = saved.tables;
        views = saved.views || {};
        sqlLog = saved.sqlLog || [];
        activeDatabase = saved.activeDatabase || 'olist_ecommerce';
        dataSourceMode = saved.dataSourceMode || 'IndexedDB Snapshot';
      } else {
        await resetToSeed(false);
      }
    } catch (err) {
      console.warn('IndexedDB unavailable, using in-memory local store:', err);
      storageMode = 'Memory (Session Fallback)';
      await resetToSeed(false);
    }
    notify({ type: 'init' });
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

  function getViews() {
    return { ...views };
  }

  function getView(viewName) {
    return views[viewName] || null;
  }

  async function createView(viewName, selectSql) {
    views[viewName] = selectSql;
    await persistSnapshotToIDB();
    notify({ type: 'create_view', view: viewName });
  }

  async function dropView(viewName) {
    delete views[viewName];
    await persistSnapshotToIDB();
    notify({ type: 'drop_view', view: viewName });
  }

  function getStorageMode() {
    return storageMode;
  }

  function getDataSourceMode() {
    return dataSourceMode;
  }

  function setDataSourceMode(label) {
    dataSourceMode = label;
  }

  function getActiveDatabase() {
    return activeDatabase;
  }

  function setActiveDatabase(name) {
    activeDatabase = name;
  }

  function setForeignKeyChecks(enabled) {
    fkChecksEnabled = Boolean(enabled);
  }

  function getForeignKeyChecks() {
    return fkChecksEnabled;
  }

  function getStats() {
    const counts = {};
    let total = 0;
    TABLE_NAMES.forEach((t) => {
      counts[t] = (memoryTables[t] || []).length;
      total += counts[t];
    });
    return {
      counts,
      totalRows: total,
      tableCount: TABLE_NAMES.length,
      viewCount: Object.keys(views).length,
      storageMode,
      dataSourceMode,
      activeDatabase
    };
  }

  function coerceRowTypes(tableName, row) {
    const schema = SCHEMA[tableName];
    const clean = { ...row };
    schema.columns.forEach((col) => {
      if (clean[col.name] !== undefined && clean[col.name] !== '' && clean[col.name] !== null && col.type === 'number') {
        const n = Number(clean[col.name]);
        if (!Number.isNaN(n)) clean[col.name] = n;
      }
    });
    return clean;
  }

  function validateForeignKeys(tableName, row) {
    if (!fkChecksEnabled) return;
    const fks = SCHEMA[tableName].fks || [];
    for (const fk of fks) {
      const val = row[fk.column];
      if (val === undefined || val === null || val === '') continue;
      if (!SCHEMA[fk.refTable]) continue;
      const refRows = getTable(fk.refTable);
      const exists = refRows.some((r) => String(r[fk.refColumn]) === String(val));
      if (!exists) {
        throw new Error(
          `Foreign Key violation on ${tableName}.${fk.column}: "${val}" does not exist in ${fk.refTable}.${fk.refColumn}`
        );
      }
    }
  }

  function validatePrimaryKeyUnique(tableName, row, existingSet = null) {
    const pkCols = SCHEMA[tableName].pk;
    for (const col of pkCols) {
      if (row[col] === undefined || row[col] === null || String(row[col]).trim() === '') {
        throw new Error(`Primary Key violation: "${tableName}.${col}" cannot be empty`);
      }
    }
    const newKey = getRowKey(tableName, row);
    const duplicate = existingSet
      ? existingSet.has(newKey)
      : getTable(tableName).some((r) => getRowKey(tableName, r) === newKey);
    if (duplicate) {
      throw new Error(`Primary Key violation: duplicate key (${newKey}) in "${tableName}"`);
    }
    if (existingSet) existingSet.add(newKey);
  }

  function formatSqlVal(v) {
    if (v === null || v === undefined || v === '') return 'NULL';
    if (typeof v === 'number') return String(v);
    return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
  }

  async function insertRow(tableName, rawRow, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const row = coerceRowTypes(tableName, rawRow);
    validatePrimaryKeyUnique(tableName, row);
    if (!options.skipFKCheck) {
      validateForeignKeys(tableName, row);
    }
    memoryTables[tableName] = [...getTable(tableName), row];
    if (!options.skipLog) {
      const cols = Object.keys(row);
      recordSQL(
        `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${cols.map((c) => formatSqlVal(row[c])).join(', ')});`,
        `INSERT 1 row into ${tableName}`
      );
    }
    await persistSnapshotToIDB();
    if (!options.silent) notify({ type: 'insert', table: tableName, row });
    return row;
  }

  async function insertRowsBatch(tableName, rawRows, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const current = getTable(tableName);
    const existingKeys = new Set(current.map((r) => getRowKey(tableName, r)));
    const inserted = [];

    for (const raw of rawRows) {
      const row = coerceRowTypes(tableName, raw);
      validatePrimaryKeyUnique(tableName, row, existingKeys);
      if (!options.skipFKCheck) validateForeignKeys(tableName, row);
      inserted.push(row);
    }

    memoryTables[tableName] = [...current, ...inserted];
    if (!options.skipLog) {
      recordSQL(`-- Batch INSERT (${inserted.length} rows) into ${tableName}`, `INSERT ${inserted.length} rows`);
    }
    await persistSnapshotToIDB();
    if (!options.silent) notify({ type: 'insert', table: tableName, count: inserted.length });
    return inserted.length;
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
      if (!options.skipLog) {
        recordSQL(`-- UPDATE ${tableName} (${updatedCount} row(s) affected)`, `UPDATE ${tableName}`);
      }
      await persistSnapshotToIDB();
      if (!options.silent) notify({ type: 'update', table: tableName, count: updatedCount });
    }
    return updatedCount;
  }

  async function deleteRows(tableName, predicateFn, options = {}) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const rows = getTable(tableName);
    const toDelete = rows.filter(predicateFn);
    if (toDelete.length === 0) return 0;

    if (!options.skipFKCheck && fkChecksEnabled) {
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
    if (!options.skipLog) {
      recordSQL(`-- DELETE FROM ${tableName} (${toDelete.length} row(s) removed)`, `DELETE ${tableName}`);
    }
    await persistSnapshotToIDB();
    if (!options.silent) notify({ type: 'delete', table: tableName, count: toDelete.length });
    return toDelete.length;
  }

  async function replaceTable(tableName, rows) {
    if (!SCHEMA[tableName]) throw new Error(`Unknown table "${tableName}"`);
    const coerced = rows.map((r) => coerceRowTypes(tableName, r));
    memoryTables[tableName] = coerced;
    dataSourceMode = 'CSV / Custom Import';
    recordSQL(`-- Replaced ${tableName} with ${coerced.length} rows`, `REPLACE ${tableName}`);
    await persistSnapshotToIDB();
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
      description: schemaDef.description || (DEFAULT_SCHEMA[cleanName]?.description || 'SQL table'),
      isCustom: !BASE_TABLE_NAMES.includes(cleanName)
    };
    TABLE_NAMES.push(cleanName);
    memoryTables[cleanName] = [];
    await persistSnapshotToIDB();
    notify({ type: 'create_table', table: cleanName });
    return true;
  }

  async function dropTable(tableName, ifExists = false, allowAny = false) {
    const cleanName = tableName.trim();
    if (!SCHEMA[cleanName]) {
      if (ifExists) return false;
      throw new Error(`Unknown table "${cleanName}"`);
    }
    if (!allowAny && fkChecksEnabled && BASE_TABLE_NAMES.includes(cleanName) && !SCHEMA[cleanName].isCustom) {
      throw new Error(
        `Core Olist table "${cleanName}" is protected while FOREIGN_KEY_CHECKS=1. Set FOREIGN_KEY_CHECKS=0 or drop custom tables.`
      );
    }
    delete SCHEMA[cleanName];
    delete memoryTables[cleanName];
    TABLE_NAMES = TABLE_NAMES.filter((t) => t !== cleanName);
    await persistSnapshotToIDB();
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
        activeDatabase,
        dataSourceMode,
        tables: memoryTables,
        views
      },
      null,
      2
    );
  }

  return {
    init,
    resetToSeed,
    loadFromSQLFiles,
    runBatch,
    subscribe,
    getTable,
    getAllTables,
    getSchema,
    getTableNames,
    getViews,
    getView,
    createView,
    dropView,
    getStorageMode,
    getDataSourceMode,
    setDataSourceMode,
    getActiveDatabase,
    setActiveDatabase,
    setForeignKeyChecks,
    getForeignKeyChecks,
    getStats,
    insertRow,
    insertRowsBatch,
    updateRows,
    deleteRows,
    replaceTable,
    createTable,
    dropTable,
    recordSQL,
    getSQLLog,
    exportTableCSV,
    exportDatabaseJSON
  };
})();
