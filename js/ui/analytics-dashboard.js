/**
 * Data Analysis Dashboard Controller ("Olist BI & Data Analytics")
 * Interactive filters, KPI cards, 5 visual analytics panels, RFM segmentation,
 * Seller Leaderboard, and CSV/Print report export.
 */

window.AnalyticsUI = (function () {
  let filters = {
    state: 'ALL',
    category: 'ALL',
    status: 'ALL'
  };

  function formatBRL(v) {
    return `R$ ${Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function exportReportCSV(metrics) {
    const rows = [
      { metric: 'Total GMV (BRL)', value: metrics.kpis.totalGMV.toFixed(2) },
      { metric: 'Product Revenue (BRL)', value: metrics.kpis.totalProductRev.toFixed(2) },
      { metric: 'Total Freight (BRL)', value: metrics.kpis.totalFreight.toFixed(2) },
      { metric: 'Total Orders', value: metrics.kpis.orderCount },
      { metric: 'Average Order Value (BRL)', value: metrics.kpis.aov.toFixed(2) },
      { metric: 'On-Time Delivery Rate (%)', value: metrics.kpis.onTimeRate.toFixed(1) },
      { metric: 'Average Delivery Days', value: metrics.kpis.avgDeliveryDays.toFixed(1) },
      { metric: 'Average Review Score', value: metrics.kpis.avgReviewScore.toFixed(2) },
      { metric: 'Unique Customers', value: metrics.kpis.uniqueCustomers },
      { metric: 'Active Sellers', value: metrics.kpis.activeSellers }
    ];
    const csv = window.OlistDB.exportTableCSV('analytics_summary', rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'olist_data_analysis_report.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function render() {
    const root = document.getElementById('analytics-root');
    if (!root) return;

    const metrics = window.OlistAnalytics.compute(filters);
    const k = metrics.kpis;

    const allStates = Array.from(
      new Set(window.OlistDB.getTable('customers').map((c) => c.customer_state).filter(Boolean))
    ).sort();
    const cats = window.OlistDB.getTable('product_category_translation');
    const statuses = Array.from(
      new Set(window.OlistDB.getTable('orders').map((o) => o.order_status).filter(Boolean))
    ).sort();

    root.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 class="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <span>📊 Olist Data Analysis & BI</span>
            <span class="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Pure JS Analytics</span>
          </h2>
          <p class="text-xs text-slate-500 mt-0.5">Live multi-table aggregations, SLA correlation, Brazil geolocation & RFM segmentation</p>
        </div>

        <div class="flex flex-wrap items-center gap-2 no-print">
          <select id="da-state-filter" class="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white">
            <option value="ALL">All States (BR)</option>
            ${allStates.map((s) => `<option value="${s}" ${filters.state === s ? 'selected' : ''}>State: ${s}</option>`).join('')}
          </select>
          <select id="da-cat-filter" class="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white">
            <option value="ALL">All Categories</option>
            ${cats.map((c) => `<option value="${escapeHTML(c.product_category_name)}" ${filters.category === c.product_category_name ? 'selected' : ''}>${escapeHTML(c.product_category_name_english)}</option>`).join('')}
          </select>
          <select id="da-status-filter" class="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white">
            <option value="ALL">All Statuses</option>
            ${statuses.map((st) => `<option value="${st}" ${filters.status === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
          <button id="da-export-btn" class="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-xl">Export KPI CSV</button>
          <button onclick="window.print()" class="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-xl">Print Report</button>
        </div>
      </div>

      <!-- KPI Strip -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div class="surface-card p-4">
          <div class="text-xs font-semibold text-slate-500 uppercase">Total GMV</div>
          <div class="text-2xl font-extrabold text-emerald-700 mt-1">${formatBRL(k.totalGMV)}</div>
          <div class="text-[11px] text-slate-500 mt-1">Products ${formatBRL(k.totalProductRev)} • Freight ${k.freightRatio.toFixed(1)}%</div>
        </div>
        <div class="surface-card p-4">
          <div class="text-xs font-semibold text-slate-500 uppercase">Orders & AOV</div>
          <div class="text-2xl font-extrabold text-slate-900 mt-1">${k.orderCount.toLocaleString()}</div>
          <div class="text-[11px] text-slate-500 mt-1">Avg Order Value: <strong class="text-slate-800">${formatBRL(k.aov)}</strong></div>
        </div>
        <div class="surface-card p-4">
          <div class="text-xs font-semibold text-slate-500 uppercase">On-Time Delivery SLA</div>
          <div class="text-2xl font-extrabold text-blue-700 mt-1">${k.onTimeRate.toFixed(1)}%</div>
          <div class="text-[11px] text-slate-500 mt-1">Avg transit: <strong class="text-slate-800">${k.avgDeliveryDays.toFixed(1)} days</strong></div>
        </div>
        <div class="surface-card p-4">
          <div class="text-xs font-semibold text-slate-500 uppercase">Customer Satisfaction</div>
          <div class="text-2xl font-extrabold text-amber-600 mt-1">★ ${k.avgReviewScore.toFixed(2)}</div>
          <div class="text-[11px] text-slate-500 mt-1">${k.reviewCount} reviews • ${k.uniqueCustomers} buyers • ${k.activeSellers} sellers</div>
        </div>
      </div>

      <!-- Row 1 Charts -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
        <div class="lg:col-span-7 surface-card p-5">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Monthly GMV & Order Volume Trend</h3>
              <p class="text-xs text-slate-500">Line: GMV (R$) • Bars: Monthly Order Count</p>
            </div>
          </div>
          <div id="chart-monthly-trend"></div>
        </div>

        <div class="lg:col-span-5 surface-card p-5">
          <div class="mb-3">
            <h3 class="text-sm font-bold text-slate-900">Top Categories by Revenue</h3>
            <p class="text-xs text-slate-500">Joined with <code class="font-mono">product_category_translation</code></p>
          </div>
          <div id="chart-top-categories"></div>
        </div>
      </div>

      <!-- Row 2 Charts -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
        <div class="lg:col-span-5 surface-card p-5">
          <div class="mb-3">
            <h3 class="text-sm font-bold text-slate-900">Brazil Geographic Demand (Geolocation)</h3>
            <p class="text-xs text-slate-500">Plotted from <code class="font-mono">geolocation_lat / lng</code> & customer states</p>
          </div>
          <div id="chart-brazil-geo"></div>
        </div>

        <div class="lg:col-span-4 surface-card p-5">
          <div class="mb-3">
            <h3 class="text-sm font-bold text-slate-900">Payment Mix & Installments</h3>
            <p class="text-xs text-slate-500">Credit Card, Boleto, Voucher & Debit breakdown</p>
          </div>
          <div id="chart-payment-donut"></div>
        </div>

        <div class="lg:col-span-3 surface-card p-5">
          <div class="mb-3">
            <h3 class="text-sm font-bold text-slate-900">Delivery Delay vs. Rating</h3>
            <p class="text-xs text-slate-500">Impact of late shipping on review score</p>
          </div>
          <div id="chart-sla-corr"></div>
        </div>
      </div>

      <!-- Row 3: RFM & Seller Leaderboard -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-5 surface-card p-5">
          <h3 class="text-sm font-bold text-slate-900 mb-1">RFM Customer Segmentation</h3>
          <p class="text-xs text-slate-500 mb-4">Recency, Frequency & Monetary cohorts across <code class="font-mono">customer_unique_id</code></p>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4">
            ${Object.entries(metrics.rfmCounts)
              .map(
                ([seg, cnt]) => `
              <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div class="text-[11px] font-semibold text-slate-600">${escapeHTML(seg)}</div>
                <div class="text-lg font-extrabold text-slate-900 mt-0.5">${cnt}</div>
              </div>
            `
              )
              .join('')}
          </div>
          <div class="text-xs font-semibold text-slate-700 mb-2">Highest Monetary Value Customers</div>
          <div class="space-y-1.5">
            ${metrics.rfmTopCustomers
              .slice(0, 5)
              .map(
                (c) => `
              <div class="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100">
                <div>
                  <span class="font-semibold text-slate-800">${escapeHTML(c.name)}</span>
                  <span class="text-slate-400">(${escapeHTML(c.state)} • ${c.frequency} orders)</span>
                </div>
                <div class="font-mono font-bold text-emerald-700">${formatBRL(c.monetary)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="lg:col-span-7 surface-card overflow-hidden">
          <div class="p-4 border-b border-slate-200">
            <h3 class="text-sm font-bold text-slate-900">Top Sellers Performance Leaderboard</h3>
            <p class="text-xs text-slate-500">Ranked by GMV with average review score and on-time fulfillment %</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th class="px-4 py-2.5">Seller</th>
                  <th class="px-4 py-2.5">UF</th>
                  <th class="px-4 py-2.5">Units</th>
                  <th class="px-4 py-2.5">GMV</th>
                  <th class="px-4 py-2.5">Avg Rating</th>
                  <th class="px-4 py-2.5">On-Time SLA</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${metrics.sellerLeaderboard
                  .map(
                    (s) => `
                  <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-semibold text-slate-800">${escapeHTML(s.name)}</td>
                    <td class="px-4 py-2.5"><span class="px-1.5 py-0.5 rounded bg-slate-100 font-mono">${escapeHTML(s.state)}</span></td>
                    <td class="px-4 py-2.5">${s.units}</td>
                    <td class="px-4 py-2.5 font-mono font-bold text-emerald-700">${formatBRL(s.gmv)}</td>
                    <td class="px-4 py-2.5 text-amber-600 font-semibold">★ ${s.avgRating}</td>
                    <td class="px-4 py-2.5 font-semibold ${s.onTimePct >= 85 ? 'text-emerald-700' : 'text-amber-600'}">${s.onTimePct}%</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Render SVG Charts
    window.OlistCharts.renderTrendChart(
      document.getElementById('chart-monthly-trend'),
      metrics.monthlyTrend
    );
    window.OlistCharts.renderHorizontalBarChart(
      document.getElementById('chart-top-categories'),
      metrics.topCategories
    );
    window.OlistCharts.renderBrazilGeoMap(
      document.getElementById('chart-brazil-geo'),
      metrics.geoBubbles
    );
    window.OlistCharts.renderDonutChart(
      document.getElementById('chart-payment-donut'),
      metrics.paymentMix,
      metrics.installmentBuckets
    );
    window.OlistCharts.renderDeliveryCorrelationChart(
      document.getElementById('chart-sla-corr'),
      metrics.deliveryCorrelation
    );

    // Bind filter events
    document.getElementById('da-state-filter').addEventListener('change', (e) => {
      filters.state = e.target.value;
      render();
    });
    document.getElementById('da-cat-filter').addEventListener('change', (e) => {
      filters.category = e.target.value;
      render();
    });
    document.getElementById('da-status-filter').addEventListener('change', (e) => {
      filters.status = e.target.value;
      render();
    });
    document.getElementById('da-export-btn').addEventListener('click', () => {
      exportReportCSV(metrics);
    });
  }

  return { render };
})();
