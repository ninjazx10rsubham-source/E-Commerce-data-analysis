/**
 * DBMS Studio Controller ("Local Relational DBMS & SQL Engine")
 * Provides Interactive ER Schema Diagram, Table Browser with PK/FK CRUD,
 * Client-Side SQL Query Console, and Kaggle Olist CSV Importer.
 */

window.DbmsUI = (function () {
  const PRESET_QUERIES = [
    {
      label: 'Top Categories by Revenue (Multi-JOIN)',
      sql: `SELECT pct.product_category_name_english AS category, COUNT(oi.order_id) AS items_sold, SUM(oi.price) AS revenue_brl, AVG(oi.freight_value) AS avg_freight
FROM order_items oi
JOIN products p ON oi.product_id = p.product_id
JOIN product_category_translation pct ON p.product_category_name = pct.product_category_name
GROUP BY pct.product_category_name_english
ORDER BY revenue_brl DESC
LIMIT 12;`
    },
    {
      label: 'Orders & Spend by Brazilian State',
      sql: `SELECT c.customer_state AS state, COUNT(o.order_id) AS total_orders, SUM(op.payment_value) AS total_gmv, AVG(op.payment_value) AS avg_order_value
FROM orders o
JOIN customers c ON o.customer_id = c.customer_id
JOIN order_payments op ON o.order_id = op.order_id
GROUP BY c.customer_state
ORDER BY total_gmv DESC;`
    },
    {
      label: 'Seller Performance (4-Table JOIN)',
      sql: `SELECT s.seller_name, s.seller_state, COUNT(oi.order_id) AS units_sold, SUM(oi.price) AS sales_brl, AVG(r.review_score) AS avg_rating
FROM order_items oi
JOIN sellers s ON oi.seller_id = s.seller_id
JOIN order_reviews r ON oi.order_id = r.order_id
GROUP BY s.seller_name, s.seller_state
ORDER BY sales_brl DESC
LIMIT 10;`
    },
    {
      label: 'Payment Methods & Installments',
      sql: `SELECT payment_type, COUNT(*) AS tx_count, AVG(payment_installments) AS avg_installments, SUM(payment_value) AS total_value
FROM order_payments
GROUP BY payment_type
ORDER BY total_value DESC;`
    },
    {
      label: 'Low-Rated Reviews Audit (Score <= 2)',
      sql: `SELECT r.review_score, r.review_comment_title, r.review_comment_message, o.order_status, o.order_delivered_customer_date, o.order_estimated_delivery_date
FROM order_reviews r
JOIN orders o ON r.order_id = o.order_id
WHERE r.review_score <= 2
ORDER BY r.review_creation_date DESC
LIMIT 15;`
    },
    {
      label: 'CREATE TABLE + INSERT + JOIN Demo',
      sql: `CREATE TABLE IF NOT EXISTS wishlists (
  wishlist_id VARCHAR(40) PRIMARY KEY,
  customer_id VARCHAR(64),
  product_id VARCHAR(64),
  priority INT,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);
INSERT INTO wishlists (wishlist_id, customer_id, product_id, priority)
VALUES ('wl_01', 'cust_0001_9e3779b1', 'prod_0001_9e3779b1', 1);
SELECT w.wishlist_id, c.customer_name, c.customer_state, p.title, w.priority
FROM wishlists w
JOIN customers c ON w.customer_id = c.customer_id
JOIN products p ON w.product_id = p.product_id;`
    },
    {
      label: 'Show All Tables & Row Counts',
      sql: `SHOW TABLES;`
    }
  ];

  let state = {
    subView: 'sql', // 'er' | 'browser' | 'sql' | 'import'
    selectedTable: 'orders',
    browserSearch: '',
    browserPage: 1,
    browserPageSize: 15,
    sqlText: PRESET_QUERIES[0].sql,
    lastResult: null,
    lastError: null,
    importLogs: []
  };

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadFile(filename, content, mime = 'text/csv;charset=utf-8;') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderERView(container) {
    const schema = window.OlistDB.getSchema();
    const stats = window.OlistDB.getStats();
    const selected = schema[state.selectedTable] || schema.orders;

    const tableOrder = window.OlistDB.getTableNames();

    container.innerHTML = `
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div class="xl:col-span-8 er-canvas surface-card p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 class="text-base font-bold text-slate-900">Entity-Relationship Schema (${tableOrder.length} Normalized Tables)</h3>
              <p class="text-xs text-slate-500">Click any table node to inspect Primary Keys (PK), Foreign Keys (FK), and referential links</p>
            </div>
            <div class="flex items-center gap-2 text-[11px]">
              <span class="pk-badge">PK</span> Primary Key
              <span class="fk-badge ml-2">FK</span> Foreign Key
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            ${tableOrder
              .map((tName) => {
                const tbl = schema[tName];
                const isSel = tName === state.selectedTable;
                return `
                  <div onclick="DbmsUI.selectERTable('${tName}')"
                    class="er-table-node cursor-pointer overflow-hidden ${isSel ? 'selected ring-2 ring-emerald-500/30' : ''}">
                    <div class="px-3 py-2 bg-slate-900 text-white flex items-center justify-between">
                      <span class="font-mono text-xs font-bold truncate">${escapeHTML(tName)}</span>
                      <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">${stats.counts[tName]} rows</span>
                    </div>
                    <div class="p-2.5 space-y-1 bg-white">
                      ${tbl.columns
                        .slice(0, 6)
                        .map(
                          (col) => `
                        <div class="flex items-center justify-between text-[11px] gap-1">
                          <span class="font-mono text-slate-700 truncate">${escapeHTML(col.name)}</span>
                          <span class="flex items-center gap-1 shrink-0">
                            ${col.pk ? '<span class="pk-badge">PK</span>' : ''}
                            ${col.fk ? '<span class="fk-badge">FK</span>' : ''}
                          </span>
                        </div>
                      `
                        )
                        .join('')}
                      ${
                        tbl.columns.length > 6
                          ? `<div class="text-[10px] text-slate-400 pt-1">+ ${tbl.columns.length - 6} more columns</div>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="mt-5 p-3.5 rounded-xl bg-white/90 border border-slate-200 text-xs text-slate-600">
            <div class="font-bold text-slate-800 mb-1.5">Relational Foreign Key Graph</div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-1.5 font-mono text-[11px]">
              <div>orders.customer_id → customers.customer_id (N:1)</div>
              <div>order_items.order_id → orders.order_id (N:1)</div>
              <div>order_items.product_id → products.product_id (N:1)</div>
              <div>order_items.seller_id → sellers.seller_id (N:1)</div>
              <div>order_payments.order_id → orders.order_id (N:1)</div>
              <div>order_reviews.order_id → orders.order_id (N:1)</div>
              <div>products.product_category_name → product_category_translation (N:1)</div>
              <div>geolocation.zip_prefix ↔ customers/sellers zip_prefix (Lookup)</div>
            </div>
          </div>
        </div>

        <div class="xl:col-span-4 surface-card p-5">
          <div class="flex items-center justify-between border-b border-slate-200 pb-3 mb-3">
            <div>
              <div class="text-xs font-semibold text-emerald-700 uppercase">Table Inspector</div>
              <h4 class="text-lg font-mono font-bold text-slate-900">${escapeHTML(selected.label)}</h4>
            </div>
            <button onclick="DbmsUI.openTableInBrowser('${escapeHTML(selected.label)}')" class="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">
              Browse Rows →
            </button>
          </div>
          <p class="text-xs text-slate-600 mb-4">${escapeHTML(selected.description)}</p>
          <div class="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            ${selected.columns
              .map(
                (c) => `
              <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <div class="font-mono font-semibold text-slate-800 truncate">${escapeHTML(c.name)}</div>
                  ${c.fk ? `<div class="text-[10px] text-blue-700 font-mono">FK → ${escapeHTML(c.fk)}</div>` : ''}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${c.pk ? '<span class="pk-badge">PK</span>' : ''}
                  ${c.fk ? '<span class="fk-badge">FK</span>' : ''}
                  <span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-mono">${escapeHTML(c.type)}</span>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderBrowserView(container) {
    const tableNames = window.OlistDB.getTableNames();
    const schema = window.OlistDB.getSchema(state.selectedTable);
    const allRows = window.OlistDB.getTable(state.selectedTable);

    const q = state.browserSearch.trim().toLowerCase();
    const filtered = q
      ? allRows.filter((r) =>
          Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q))
        )
      : allRows;

    const totalPages = Math.max(1, Math.ceil(filtered.length / state.browserPageSize));
    if (state.browserPage > totalPages) state.browserPage = 1;
    const paged = filtered.slice(
      (state.browserPage - 1) * state.browserPageSize,
      state.browserPage * state.browserPageSize
    );

    const cols =
      allRows.length > 0
        ? Object.keys(allRows[0])
        : schema.columns.map((c) => c.name);

    container.innerHTML = `
      <div class="surface-card overflow-hidden">
        <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <select id="db-table-select" class="px-3 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-xl bg-white">
              ${tableNames
                .map(
                  (t) =>
                    `<option value="${t}" ${state.selectedTable === t ? 'selected' : ''}>${t} (${window.OlistDB.getTable(t).length})</option>`
                )
                .join('')}
            </select>
            <input id="db-row-search" type="text" value="${escapeHTML(state.browserSearch)}" placeholder="Filter rows..."
              class="px-3 py-2 text-sm border border-slate-300 rounded-xl w-56" />
          </div>
          <div class="flex items-center gap-2">
            <button onclick="DbmsUI.openInsertRowModal()" class="px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl">+ Insert Row</button>
            <button onclick="DbmsUI.exportSelectedTableCSV()" class="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-xl">Export CSV</button>
          </div>
        </div>

        <div class="overflow-x-auto max-h-[460px]">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-700 font-mono text-[11px] sticky top-0 border-b border-slate-200">
              <tr>
                ${cols.map((c) => `<th class="px-3 py-2.5 whitespace-nowrap">${escapeHTML(c)}</th>`).join('')}
                <th class="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${
                paged.length === 0
                  ? `<tr><td colspan="${cols.length + 1}" class="px-4 py-8 text-center text-slate-500">No rows found.</td></tr>`
                  : paged
                      .map((row, idx) => {
                        const globalIdx = (state.browserPage - 1) * state.browserPageSize + idx;
                        return `
                          <tr class="hover:bg-slate-50">
                            ${cols
                              .map(
                                (c) =>
                                  `<td class="px-3 py-2 whitespace-nowrap max-w-[220px] truncate font-mono text-[11px] text-slate-700" title="${escapeHTML(row[c])}">${escapeHTML(row[c] ?? '')}</td>`
                              )
                              .join('')}
                            <td class="px-3 py-2 text-right">
                              <button onclick="DbmsUI.deleteRowAt(${globalIdx}, '${escapeHTML(q)}')" class="text-red-600 hover:underline font-semibold">Delete</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>

        <div class="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>Showing ${paged.length} of ${filtered.length} rows (PK: <code class="font-mono">${schema.pk.join(', ')}</code>)</span>
          <div class="flex items-center gap-2">
            <button ${state.browserPage <= 1 ? 'disabled' : ''} onclick="DbmsUI.setBrowserPage(${state.browserPage - 1})" class="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40">Prev</button>
            <span>Page ${state.browserPage}/${totalPages}</span>
            <button ${state.browserPage >= totalPages ? 'disabled' : ''} onclick="DbmsUI.setBrowserPage(${state.browserPage + 1})" class="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('db-table-select').addEventListener('change', (e) => {
      state.selectedTable = e.target.value;
      state.browserPage = 1;
      state.browserSearch = '';
      renderBrowserView(container);
    });

    document.getElementById('db-row-search').addEventListener('input', (e) => {
      state.browserSearch = e.target.value;
      state.browserPage = 1;
      renderBrowserView(container);
      const inp = document.getElementById('db-row-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
  }

  function openInsertRowModal() {
    const schema = window.OlistDB.getSchema(state.selectedTable);
    const modal = document.getElementById('app-modal');
    const content = document.getElementById('app-modal-content');

    content.innerHTML = `
      <div class="p-6 max-w-lg w-full">
        <div class="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
          <div>
            <h3 class="text-base font-bold text-slate-900">Insert into <code class="font-mono">${escapeHTML(state.selectedTable)}</code></h3>
            <p class="text-xs text-slate-500">Enforces Primary Key uniqueness & Foreign Key referential integrity</p>
          </div>
          <button onclick="AppUI.closeModal()" class="text-slate-400 hover:text-slate-700 text-xl">✕</button>
        </div>
        <form id="dbms-insert-form" class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          ${schema.columns
            .map(
              (c) => `
            <div>
              <label class="flex items-center justify-between text-xs font-mono font-semibold text-slate-700 mb-1">
                <span>${escapeHTML(c.name)} ${c.pk ? '<span class="pk-badge">PK</span>' : ''} ${c.fk ? '<span class="fk-badge">FK</span>' : ''}</span>
                <span class="text-[10px] text-slate-400">${escapeHTML(c.type)}</span>
              </label>
              <input name="${escapeHTML(c.name)}" type="${c.type === 'number' ? 'number' : 'text'}" step="any"
                ${c.pk ? 'required' : ''}
                placeholder="${c.fk ? `Must exist in ${escapeHTML(c.fk)}` : ''}"
                class="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg" />
            </div>
          `
            )
            .join('')}
          <button type="submit" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm">
            Commit INSERT
          </button>
        </form>
      </div>
    `;
    modal.classList.remove('hidden');

    document.getElementById('dbms-insert-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);
      const row = {};
      for (const [k, v] of formData.entries()) {
        if (v !== '') row[k] = v;
      }
      try {
        await window.OlistDB.insertRow(state.selectedTable, row);
        window.AppUI.closeModal();
        window.AppUI.toast(`Inserted row into ${state.selectedTable}`, 'success');
      } catch (err) {
        window.AppUI.toast(err.message, 'error');
      }
    });
  }

  async function deleteRowAt(filteredIdx, queryStr) {
    const allRows = window.OlistDB.getTable(state.selectedTable);
    const q = (queryStr || '').toLowerCase();
    const filtered = q
      ? allRows.filter((r) =>
          Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q))
        )
      : allRows;
    const target = filtered[filteredIdx];
    if (!target) return;

    const pkCols = window.OlistDB.getSchema(state.selectedTable).pk;
    try {
      await window.OlistDB.deleteRows(state.selectedTable, (row) =>
        pkCols.every((col) => String(row[col]) === String(target[col]))
      );
      window.AppUI.toast(`Deleted row from ${state.selectedTable}`, 'success');
    } catch (err) {
      window.AppUI.toast(err.message, 'error');
    }
  }

  async function runSQLQuery() {
    const textarea = document.getElementById('sql-query-input');
    if (textarea) state.sqlText = textarea.value;
    try {
      state.lastResult = await window.OlistSQL.execute(state.sqlText);
      state.lastError = null;
    } catch (err) {
      state.lastResult = null;
      state.lastError = err.message;
    }
    render();
  }

  function renderSQLView(container) {
    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-4 space-y-4">
          <div class="surface-card p-4">
            <h3 class="text-sm font-bold text-slate-900 mb-1">Prebuilt DBMS Lab Queries</h3>
            <p class="text-xs text-slate-500 mb-3">Click a query to load & execute against local IndexedDB tables</p>
            <div class="space-y-2">
              ${PRESET_QUERIES.map(
                (q, idx) => `
                <button onclick="DbmsUI.loadPreset(${idx})"
                  class="w-full text-left px-3 py-2 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/60 text-xs font-medium text-slate-700 transition">
                  ${escapeHTML(q.label)}
                </button>
              `
              ).join('')}
            </div>
          </div>

          <div class="surface-card p-4">
            <h3 class="text-sm font-bold text-slate-900 mb-1">Repo `.sql` Scripts</h3>
            <p class="text-xs text-slate-500 mb-2.5">Load &amp; run the actual MySQL `.sql` files from <code class="font-mono">sql/</code></p>
            <div class="grid grid-cols-1 gap-2">
              <button onclick="DbmsUI.loadRepoSQLFile('sql/01_schema.sql')" class="w-full text-left px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-xs font-mono font-semibold text-blue-800 transition">
                📄 Load sql/01_schema.sql
              </button>
              <button onclick="DbmsUI.loadRepoSQLFile('sql/03_analysis_queries.sql')" class="w-full text-left px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-xs font-mono font-semibold text-blue-800 transition">
                📊 Load sql/03_analysis_queries.sql
              </button>
            </div>
          </div>

          <div class="surface-card p-4 text-xs text-slate-600 space-y-1.5">
            <div class="font-bold text-slate-800">Supported SQL Grammar</div>
            <p><code class="font-mono text-emerald-700">CREATE TABLE</code> / <code class="font-mono text-emerald-700">DROP TABLE</code> / <code class="font-mono text-emerald-700">CREATE VIEW</code></p>
            <p><code class="font-mono text-emerald-700">WITH CTE</code>, <code class="font-mono text-emerald-700">SELECT</code>, aggregates (<code class="font-mono">COUNT(DISTINCT), SUM, AVG</code>), <code class="font-mono">CASE WHEN</code></p>
            <p><code class="font-mono text-emerald-700">INNER / LEFT JOIN</code> chained across Olist tables</p>
            <p><code class="font-mono text-emerald-700">WHERE</code> (<code class="font-mono">=, !=, &gt;, &lt;, BETWEEN, LIKE, IN, AND, OR</code>)</p>
            <p><code class="font-mono text-emerald-700">GROUP BY</code>, <code class="font-mono">ORDER BY</code>, <code class="font-mono">LIMIT</code>, <code class="font-mono">DATE_FORMAT</code>, <code class="font-mono">DATEDIFF</code></p>
            <p><code class="font-mono text-emerald-700">INSERT INTO</code> (multi-row), <code class="font-mono">UPDATE</code>, <code class="font-mono">DELETE FROM</code></p>
          </div>
        </div>

        <div class="lg:col-span-8 space-y-4">
          <div class="surface-card p-4">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold uppercase tracking-wide text-slate-600">Interactive SQL Console (Client-Side JS Engine)</span>
              <div class="flex items-center gap-2">
                ${
                  state.lastResult && state.lastResult.rows.length > 0
                    ? `<button onclick="DbmsUI.exportSQLResultCSV()" class="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50">Export Result CSV</button>`
                    : ''
                }
                <button onclick="DbmsUI.runSQLQuery()" class="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm">
                  ▶ Run Query (Ctrl+Enter)
                </button>
              </div>
            </div>
            <textarea id="sql-query-input" rows="7" class="sql-editor w-full p-3.5 text-xs bg-slate-900 text-emerald-300 rounded-xl border border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500">${escapeHTML(state.sqlText)}</textarea>
          </div>

          <div class="surface-card overflow-hidden">
            ${
              state.lastError
                ? `<div class="p-4 bg-red-50 text-red-700 text-xs font-mono">❌ SQL Error: ${escapeHTML(state.lastError)}</div>`
                : state.lastResult
                  ? `
                  <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span class="font-semibold text-slate-700">✓ ${escapeHTML(state.lastResult.summary)}</span>
                    <span class="font-mono text-emerald-700 font-semibold">${state.lastResult.executionMs} ms</span>
                  </div>
                  <div class="overflow-x-auto max-h-[380px]">
                    <table class="w-full text-left text-xs">
                      <thead class="bg-slate-100 text-slate-700 font-mono text-[11px] sticky top-0">
                        <tr>
                          ${state.lastResult.columns.map((c) => `<th class="px-3 py-2 whitespace-nowrap">${escapeHTML(c)}</th>`).join('')}
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100">
                        ${
                          state.lastResult.rows.length === 0
                            ? `<tr><td colspan="${state.lastResult.columns.length}" class="px-4 py-6 text-center text-slate-500">Query returned 0 rows.</td></tr>`
                            : state.lastResult.rows
                                .slice(0, 200)
                                .map(
                                  (r) => `
                              <tr class="hover:bg-slate-50">
                                ${state.lastResult.columns
                                  .map(
                                    (c) =>
                                      `<td class="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap max-w-[260px] truncate">${escapeHTML(r[c] ?? '')}</td>`
                                  )
                                  .join('')}
                              </tr>
                            `
                                )
                                .join('')
                        }
                      </tbody>
                    </table>
                  </div>
                `
                  : `<div class="p-8 text-center text-xs text-slate-500">Click "Run Query" to execute SQL against your local Brazilian E-Commerce database.</div>`
            }
          </div>
        </div>
      </div>
    `;

    const editor = document.getElementById('sql-query-input');
    editor.addEventListener('input', (e) => {
      state.sqlText = e.target.value;
    });
    editor.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runSQLQuery();
      }
    });
  }

  function renderImportView(container) {
    const stats = window.OlistDB.getStats();
    const sqlHistory = window.OlistDB.getSQLLog ? window.OlistDB.getSQLLog() : [];

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-7 surface-card p-5 space-y-5">
          <div class="p-4 rounded-2xl border border-blue-200 bg-blue-50/40 space-y-3">
            <div>
              <h3 class="text-base font-bold text-slate-900">Execute Any <code class="font-mono">.sql</code> File Directly</h3>
              <p class="text-xs text-slate-600 mt-0.5">
                Upload any <code class="font-mono">.sql</code> script (<code class="font-mono">01_schema.sql</code>, <code class="font-mono">02_seed_data.sql</code>, <code class="font-mono">03_analysis_queries.sql</code>, or your custom MySQL dump) to create tables, insert rows, and update the storefront &amp; analytics live.
              </p>
            </div>
            <label class="flex flex-col items-center justify-center border-2 border-dashed border-blue-300 bg-white hover:bg-blue-50/50 rounded-xl p-5 cursor-pointer transition text-center">
              <div class="text-2xl mb-1">📜</div>
              <div class="text-xs font-semibold text-slate-800">Click to choose <code class="font-mono">.sql</code> file(s) to execute</div>
              <input id="sql-file-input" type="file" accept=".sql" multiple class="hidden" />
            </label>
          </div>

          <div>
            <h3 class="text-base font-bold text-slate-900">Import Kaggle Olist Brazilian E-Commerce CSVs Locally</h3>
            <p class="text-xs text-slate-500 mt-1">
              Upload one or multiple official Kaggle Olist CSV files directly in your browser. Zero server or Supabase needed — parsed in pure JS and persisted to IndexedDB.
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Target Table</label>
              <select id="csv-target-table" class="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white">
                <option value="AUTO">Auto-detect from Kaggle filename / headers</option>
                ${window.OlistDB.getTableNames()
                  .map((t) => `<option value="${t}">${t}</option>`)
                  .join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Max Rows per CSV (Memory Guard)</label>
              <select id="csv-max-rows" class="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white">
                <option value="1500">1,500 rows (Fastest)</option>
                <option value="3000" selected>3,000 rows (Recommended)</option>
                <option value="10000">10,000 rows</option>
                <option value="30000">30,000 rows (Heavy)</option>
              </select>
            </div>
          </div>

          <label id="csv-dropzone" class="flex flex-col items-center justify-center border-2 border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 rounded-2xl p-8 cursor-pointer transition text-center">
            <div class="text-3xl mb-2">📂</div>
            <div class="text-sm font-semibold text-slate-800">Click to choose Kaggle Olist CSV file(s)</div>
            <div class="text-xs text-slate-500 mt-1">Supports <code class="font-mono">olist_orders_dataset.csv</code>, <code class="font-mono">olist_order_items_dataset.csv</code>, etc.</div>
            <input id="csv-file-input" type="file" accept=".csv" multiple class="hidden" />
          </label>

          ${
            state.importLogs.length > 0
              ? `<div class="p-3 bg-slate-900 text-emerald-300 rounded-xl font-mono text-xs space-y-1 max-h-40 overflow-y-auto">
                  ${state.importLogs.map((l) => `<div>${escapeHTML(l)}</div>`).join('')}
                </div>`
              : ''
          }
        </div>

        <div class="lg:col-span-5 surface-card p-5 space-y-4">
          <h3 class="text-base font-bold text-slate-900">SQL Source &amp; Database Backup</h3>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <div class="flex justify-between gap-2"><span>Data Source:</span><strong class="text-blue-700 text-right">${escapeHTML(stats.dataSourceMode || 'SQL Files')}</strong></div>
            <div class="flex justify-between"><span>Storage Engine:</span><strong class="text-emerald-700">${escapeHTML(stats.storageMode)}</strong></div>
            <div class="flex justify-between"><span>Tables / Views:</span><strong>${stats.tableCount || 9} tables • ${stats.viewCount || 0} views</strong></div>
            <div class="flex justify-between"><span>Total Relational Rows:</span><strong>${stats.totalRows.toLocaleString()}</strong></div>
          </div>

          <div class="space-y-2">
            <button onclick="DbmsUI.exportMySQLDump()" class="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">
              🐬 Export Live MySQL Database (.sql)
            </button>
            <button onclick="DbmsUI.exportSQLHistory()" class="w-full py-2.5 px-4 border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold rounded-xl transition">
              📜 Download Live SQL Audit Log (${sqlHistory.length} queries)
            </button>
            <button onclick="DbmsUI.exportDatabaseJSON()" class="w-full py-2.5 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl transition">
              ⬇ Export Entire Database Snapshot (.json)
            </button>
            <button onclick="DbmsUI.confirmResetSeed()" class="w-full py-2.5 px-4 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-xl transition">
              ↺ Reload from sql/01_schema.sql + sql/02_seed_data.sql
            </button>
          </div>

          ${
            sqlHistory.length > 0
              ? `<div class="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11px] font-mono space-y-1.5 max-h-44 overflow-y-auto">
                  <div class="text-emerald-400 font-bold">Recent Executed SQL Statements</div>
                  ${sqlHistory
                    .slice(0, 10)
                    .map(
                      (h) =>
                        `<div class="border-b border-slate-800 pb-1"><span class="text-slate-400">[${escapeHTML(h.timestamp)}]</span> ${escapeHTML(h.sql.slice(0, 140))}</div>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 space-y-1">
            <div class="font-bold">Run in MySQL Workbench / XAMPP phpMyAdmin</div>
            <div>Ready-made SQL scripts in <code class="font-mono">sql/</code>:</div>
            <div class="flex flex-wrap gap-2 pt-1 font-mono">
              <a href="sql/01_schema.sql" download class="underline hover:text-blue-700">01_schema.sql</a>
              <a href="sql/02_seed_data.sql" download class="underline hover:text-blue-700">02_seed_data.sql</a>
              <a href="sql/03_analysis_queries.sql" download class="underline hover:text-blue-700">03_analysis_queries.sql</a>
            </div>
          </div>

          <div class="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <strong>Supported Kaggle Filenames:</strong>
            <ul class="list-disc pl-4 mt-1 space-y-0.5 font-mono">
              <li>olist_customers_dataset.csv</li>
              <li>olist_orders_dataset.csv</li>
              <li>olist_order_items_dataset.csv</li>
              <li>olist_order_payments_dataset.csv</li>
              <li>olist_order_reviews_dataset.csv</li>
              <li>olist_products_dataset.csv</li>
              <li>olist_sellers_dataset.csv</li>
              <li>olist_geolocation_dataset.csv</li>
              <li>product_category_name_translation.csv</li>
            </ul>
          </div>
        </div>
      </div>
    `;

    const sqlInput = document.getElementById('sql-file-input');
    if (sqlInput) {
      sqlInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        for (const file of files) {
          try {
            const sqlText = await file.text();
            const res = await window.OlistSQL.execute(sqlText);
            window.OlistDB.setDataSourceMode(`Executed .sql file (${file.name})`);
            state.importLogs.unshift(`✓ Executed ${file.name}: ${res.summary} (${res.executionMs} ms)`);
            window.AppUI.toast(`Executed ${file.name} successfully!`, 'success');
          } catch (err) {
            state.importLogs.unshift(`✕ SQL error in ${file.name}: ${err.message}`);
            window.AppUI.toast(err.message, 'error');
          }
        }
        render();
      });
    }

    document.getElementById('csv-file-input').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;
      const targetOverride = document.getElementById('csv-target-table').value;
      const maxRows = Number(document.getElementById('csv-max-rows').value || 3000);

      for (const file of files) {
        try {
          const res = await window.OlistCSV.importFile(
            file,
            targetOverride === 'AUTO' ? null : targetOverride,
            maxRows
          );
          state.importLogs.unshift(
            `✓ Imported ${res.importedCount} unique rows into [${res.tableName}] from ${file.name}`
          );
          window.AppUI.toast(`Imported ${res.importedCount} rows into ${res.tableName}`, 'success');
        } catch (err) {
          state.importLogs.unshift(`✕ Failed ${file.name}: ${err.message}`);
          window.AppUI.toast(err.message, 'error');
        }
      }
      render();
    });
  }

  function render() {
    const root = document.getElementById('dbms-root');
    if (!root) return;

    root.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 class="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <span>🗄️ Relational DBMS Studio</span>
            <span class="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">${escapeHTML(window.OlistDB.getStorageMode())}</span>
          </h2>
          <p class="text-xs text-slate-500 mt-0.5">Normalized 9-table Olist schema, PK/FK integrity, pure JS SQL engine & local Kaggle CSV loader</p>
        </div>
        <div class="inline-flex bg-slate-200/70 p-1 rounded-xl gap-1 flex-wrap">
          <button onclick="DbmsUI.setSubView('sql')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'sql' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">SQL Console</button>
          <button onclick="DbmsUI.setSubView('er')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'er' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">ER Diagram</button>
          <button onclick="DbmsUI.setSubView('browser')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'browser' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Table Browser & CRUD</button>
          <button onclick="DbmsUI.setSubView('import')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'import' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">.sql Runner &amp; CSV</button>
        </div>
      </div>
      <div id="dbms-subview"></div>
    `;

    const sub = document.getElementById('dbms-subview');
    if (state.subView === 'er') renderERView(sub);
    else if (state.subView === 'browser') renderBrowserView(sub);
    else if (state.subView === 'import') renderImportView(sub);
    else renderSQLView(sub);
  }

  return {
    render,
    setSubView: (v) => {
      state.subView = v;
      render();
    },
    selectERTable: (t) => {
      state.selectedTable = t;
      render();
    },
    openTableInBrowser: (t) => {
      state.selectedTable = t;
      state.subView = 'browser';
      state.browserPage = 1;
      render();
    },
    setBrowserPage: (p) => {
      state.browserPage = p;
      render();
    },
    openInsertRowModal,
    deleteRowAt,
    exportSelectedTableCSV: () => {
      const csv = window.OlistDB.exportTableCSV(state.selectedTable);
      downloadFile(`${state.selectedTable}.csv`, csv);
    },
    exportSQLResultCSV: () => {
      if (!state.lastResult || !state.lastResult.rows.length) return;
      const csv = window.OlistDB.exportTableCSV('query_result', state.lastResult.rows);
      downloadFile('sql_query_result.csv', csv);
    },
    exportDatabaseJSON: () => {
      const json = window.OlistDB.exportDatabaseJSON();
      downloadFile('olist_local_db_snapshot.json', json, 'application/json;charset=utf-8;');
    },
    exportMySQLDump: () => {
      const sqlVal = (v) => {
        if (v === null || v === undefined || v === '') return 'NULL';
        if (typeof v === 'number') return String(v);
        return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
      };
      const lines = [
        '-- Live MySQL Dump exported from Mercado Brasil Local DB',
        'CREATE DATABASE IF NOT EXISTS olist_ecommerce;',
        'USE olist_ecommerce;',
        ''
      ];
      const tables = window.OlistDB.getTableNames();
      tables.forEach((t) => {
        const schema = window.OlistDB.getSchema(t);
        const rows = window.OlistDB.getTable(t);
        const colDefs = schema.columns.map((c) => {
          const sqlType =
            c.type === 'number'
              ? 'DECIMAL(12,2)'
              : c.type === 'datetime'
                ? 'DATETIME'
                : 'VARCHAR(255)';
          return `  ${c.name} ${sqlType}`;
        });
        if (schema.pk && schema.pk.length) {
          colDefs.push(`  PRIMARY KEY (${schema.pk.join(', ')})`);
        }
        lines.push(`DROP TABLE IF EXISTS ${t};`);
        lines.push(`CREATE TABLE ${t} (\n${colDefs.join(',\n')}\n) ENGINE=InnoDB;`);
        if (rows.length > 0) {
          const cols = Object.keys(rows[0]);
          const vals = rows
            .map((r) => '(' + cols.map((c) => sqlVal(r[c])).join(', ') + ')')
            .join(',\n  ');
          lines.push(`INSERT INTO ${t} (${cols.join(', ')}) VALUES\n  ${vals};`);
        }
        lines.push('');
      });
      downloadFile('olist_live_mysql_dump.sql', lines.join('\n'), 'text/sql;charset=utf-8;');
    },
    confirmResetSeed: async () => {
      await window.OlistDB.resetToSeed();
      window.AppUI.toast('Database reloaded from sql/01_schema.sql + sql/02_seed_data.sql!', 'success');
    },
    exportSQLHistory: () => {
      const log = window.OlistDB.getSQLLog ? window.OlistDB.getSQLLog() : [];
      const content =
        '-- Live SQL Audit Log from Mercado Brasil\n\n' +
        log
          .slice()
          .reverse()
          .map((item) => `-- [${item.timestamp}] ${item.summary}\n${item.sql}`)
          .join('\n\n');
      downloadFile('olist_sql_history.sql', content, 'text/sql;charset=utf-8;');
    },
    loadRepoSQLFile: async (filePath) => {
      try {
        const res = await fetch(filePath, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Could not load ${filePath} (open via http:// or GitHub Pages)`);
        state.sqlText = await res.text();
        state.lastError = null;
        render();
        window.AppUI.toast(`Loaded ${filePath} into SQL Console`, 'info');
      } catch (err) {
        window.AppUI.toast(err.message, 'error');
      }
    },
    loadPreset: async (idx) => {
      state.sqlText = PRESET_QUERIES[idx].sql;
      await runSQLQuery();
    },
    runSQLQuery
  };
})();
