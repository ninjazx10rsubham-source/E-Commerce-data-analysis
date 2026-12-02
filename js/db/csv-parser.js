/**
 * Pure JS RFC-4180 CSV Parser & Kaggle Olist Dataset Auto-Mapper
 * Supports streaming/row-capped local CSV imports directly in the browser.
 */

window.OlistCSV = (function () {
  const KAGGLE_FILE_MAP = {
    olist_customers_dataset: 'customers',
    olist_sellers_dataset: 'sellers',
    product_category_name_translation: 'product_category_translation',
    olist_products_dataset: 'products',
    olist_orders_dataset: 'orders',
    olist_order_items_dataset: 'order_items',
    olist_order_payments_dataset: 'order_payments',
    olist_order_reviews_dataset: 'order_reviews',
    olist_geolocation_dataset: 'geolocation'
  };

  function detectTableFromFileName(fileName) {
    const clean = fileName.toLowerCase().replace(/\.csv$/i, '');
    for (const [pattern, tableName] of Object.entries(KAGGLE_FILE_MAP)) {
      if (clean.includes(pattern)) return tableName;
    }
    const directTables = window.OlistDB.getTableNames();
    for (const t of directTables) {
      if (clean.includes(t)) return t;
    }
    return null;
  }

  function detectTableFromHeaders(headers) {
    const set = new Set(headers.map((h) => h.trim()));
    if (set.has('customer_id') && set.has('customer_unique_id')) return 'customers';
    if (set.has('seller_id') && set.has('seller_zip_code_prefix')) return 'sellers';
    if (set.has('product_category_name_english')) return 'product_category_translation';
    if (set.has('product_id') && set.has('product_weight_g')) return 'products';
    if (set.has('order_id') && set.has('order_status')) return 'orders';
    if (set.has('order_item_id') && set.has('freight_value')) return 'order_items';
    if (set.has('payment_sequential') && set.has('payment_type')) return 'order_payments';
    if (set.has('review_id') && set.has('review_score')) return 'order_reviews';
    if (set.has('geolocation_zip_code_prefix')) return 'geolocation';
    return null;
  }

  function parseCSV(text, maxRows = 5000) {
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;
    let headers = null;

    const len = text.length;
    for (let i = 0; i < len; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentField += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          currentRow.push(currentField);
          currentField = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(currentField);
          currentField = '';
          if (!headers) {
            headers = currentRow.map((h) => h.trim().replace(/^\uFEFF/, ''));
          } else if (currentRow.some((c) => c !== '')) {
            rows.push(rowToObject(headers, currentRow));
            if (rows.length >= maxRows) break;
          }
          currentRow = [];
          i++;
        } else if (ch === '\n' || ch === '\r') {
          currentRow.push(currentField);
          currentField = '';
          if (!headers) {
            headers = currentRow.map((h) => h.trim().replace(/^\uFEFF/, ''));
          } else if (currentRow.some((c) => c !== '')) {
            rows.push(rowToObject(headers, currentRow));
            if (rows.length >= maxRows) break;
          }
          currentRow = [];
        } else {
          currentField += ch;
        }
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      if (!headers) {
        headers = currentRow.map((h) => h.trim().replace(/^\uFEFF/, ''));
      } else if (currentRow.some((c) => c !== '') && rows.length < maxRows) {
        rows.push(rowToObject(headers, currentRow));
      }
    }

    return { headers: headers || [], rows };
  }

  function rowToObject(headers, values) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      const key = headers[i];
      if (!key) continue;
      obj[key] = values[i] !== undefined ? values[i].trim() : '';
    }
    return obj;
  }

  async function importFile(file, tableOverride = null, maxRows = 3000) {
    const text = await file.text();
    const { headers, rows } = parseCSV(text, maxRows);
    const targetTable =
      tableOverride || detectTableFromFileName(file.name) || detectTableFromHeaders(headers);

    if (!targetTable) {
      throw new Error(
        `Could not detect Olist table for "${file.name}". Select a target table manually.`
      );
    }

    // Deduplicate by primary key for geolocation or duplicate rows in Kaggle CSVs
    const schema = window.OlistDB.getSchema(targetTable);
    const pkCols = schema.pk;
    const seen = new Set();
    const deduped = [];

    for (const row of rows) {
      const key = pkCols.map((c) => row[c] ?? '').join('::');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      deduped.push(row);
    }

    await window.OlistDB.replaceTable(targetTable, deduped);
    return { tableName: targetTable, importedCount: deduped.length, totalParsed: rows.length };
  }

  return {
    parseCSV,
    detectTableFromFileName,
    detectTableFromHeaders,
    importFile
  };
})();
