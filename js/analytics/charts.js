/**
 * Pure Vanilla JS Interactive SVG Chart Library
 * Zero external dependencies — renders crisp responsive SVG charts with hover tooltips.
 */

window.OlistCharts = (function () {
  function getTooltip() {
    let tip = document.getElementById('chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'chart-tooltip';
      tip.className = 'chart-tooltip';
      document.body.appendChild(tip);
    }
    return tip;
  }

  function showTip(e, html) {
    const tip = getTooltip();
    tip.innerHTML = html;
    tip.classList.add('visible');
    const x = Math.min(window.innerWidth - 270, e.clientX + 14);
    const y = Math.max(10, e.clientY - 28);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  function hideTip() {
    const tip = document.getElementById('chart-tooltip');
    if (tip) tip.classList.remove('visible');
  }

  function formatBRL(v) {
    return `R$ ${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
  }

  // 1. Monthly GMV & Order Volume Trend (Bars + Smooth Line)
  function renderTrendChart(container, data) {
    if (!data || data.length === 0) {
      container.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">No trend data for selected filters.</div>`;
      return;
    }
    const w = 620;
    const h = 250;
    const pad = { top: 20, right: 44, bottom: 38, left: 56 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;

    const maxGmv = Math.max(...data.map((d) => d.gmv), 100);
    const maxOrders = Math.max(...data.map((d) => d.orders), 1);

    const stepX = innerW / Math.max(data.length, 1);
    const barW = Math.max(6, Math.min(24, stepX * 0.55));

    const yGrid = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const y = pad.top + innerH * (1 - t);
        const val = maxGmv * t;
        return `
          <line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />
          <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${Math.round(val / 1000)}k</text>
        `;
      })
      .join('');

    const linePts = data.map((d, i) => {
      const cx = pad.left + i * stepX + stepX / 2;
      const cy = pad.top + innerH * (1 - d.gmv / maxGmv);
      return { cx, cy, d };
    });

    const polyline = linePts.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' ');
    const areaPath = `M ${linePts[0].cx},${pad.top + innerH} L ${linePts
      .map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`)
      .join(' L ')} L ${linePts[linePts.length - 1].cx},${pad.top + innerH} Z`;

    const bars = data
      .map((d, i) => {
        const bx = pad.left + i * stepX + (stepX - barW) / 2;
        const bh = (d.orders / maxOrders) * (innerH * 0.45);
        const by = pad.top + innerH - bh;
        const showLabel = data.length <= 12 || i % Math.ceil(data.length / 8) === 0;
        return `
          <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="#cbd5e1" opacity="0.7"
            class="trend-hit cursor-pointer hover:fill-emerald-400" data-idx="${i}" />
          ${
            showLabel
              ? `<text x="${(bx + barW / 2).toFixed(1)}" y="${h - 14}" text-anchor="middle" font-size="9.5" fill="#64748b">${d.month}</text>`
              : ''
          }
        `;
      })
      .join('');

    const dots = linePts
      .map(
        (p, i) => `
      <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="4" fill="#059669" stroke="#ffffff" stroke-width="1.5"
        class="trend-hit cursor-pointer" data-idx="${i}" />
    `
      )
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" class="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="gmvAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.28" />
            <stop offset="100%" stop-color="#10b981" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${yGrid}
        ${bars}
        <path d="${areaPath}" fill="url(#gmvAreaGrad)" />
        <polyline fill="none" stroke="#059669" stroke-width="2.5" stroke-linejoin="round" points="${polyline}" />
        ${dots}
      </svg>
    `;

    container.querySelectorAll('.trend-hit').forEach((el) => {
      const idx = Number(el.getAttribute('data-idx'));
      const d = data[idx];
      el.addEventListener('mousemove', (e) =>
        showTip(
          e,
          `<div class="font-bold text-emerald-300">${d.month}</div><div>GMV: <strong>${formatBRL(d.gmv)}</strong></div><div>Orders: <strong>${d.orders}</strong></div>`
        )
      );
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 2. Horizontal Category Bar Chart
  function renderHorizontalBarChart(container, data) {
    if (!data || data.length === 0) {
      container.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">No category data available.</div>`;
      return;
    }
    const maxVal = Math.max(...data.map((d) => d.revenue), 1);

    container.innerHTML = `
      <div class="space-y-2.5">
        ${data
          .map((d, idx) => {
            const pct = Math.max(4, (d.revenue / maxVal) * 100);
            return `
              <div class="cat-bar-row group cursor-pointer" data-idx="${idx}">
                <div class="flex items-center justify-between text-xs mb-1">
                  <span class="font-medium text-slate-700 capitalize truncate max-w-[60%]">${d.name}</span>
                  <span class="font-mono font-semibold text-slate-800">${formatBRL(d.revenue)} <span class="text-slate-400 font-normal">(${d.units})</span></span>
                </div>
                <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 group-hover:from-emerald-600 group-hover:to-teal-500 transition-all" style="width: ${pct.toFixed(1)}%"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    container.querySelectorAll('.cat-bar-row').forEach((el) => {
      const d = data[Number(el.getAttribute('data-idx'))];
      el.addEventListener('mousemove', (e) =>
        showTip(
          e,
          `<div class="font-bold capitalize text-emerald-300">${d.name}</div><div>Revenue: <strong>${formatBRL(d.revenue)}</strong></div><div>Units Sold: <strong>${d.units}</strong></div><div>Freight: <strong>${formatBRL(d.freight)}</strong></div>`
        )
      );
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 3. Payment Method Donut Chart
  function renderDonutChart(container, paymentMix, installments) {
    if (!paymentMix || paymentMix.length === 0) {
      container.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">No payment data.</div>`;
      return;
    }
    const colors = ['#059669', '#2563eb', '#eab308', '#8b5cf6', '#f97316'];
    const total = paymentMix.reduce((s, p) => s + p.value, 0) || 1;
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const segments = paymentMix.map((p, i) => {
      const frac = p.value / total;
      const dash = frac * circumference;
      const seg = {
        ...p,
        pct: (frac * 100).toFixed(1),
        color: colors[i % colors.length],
        dash,
        offset
      };
      offset += dash;
      return seg;
    });

    container.innerHTML = `
      <div class="flex flex-col sm:flex-row items-center gap-5">
        <div class="relative w-40 h-40 shrink-0">
          <svg viewBox="0 0 160 160" class="w-full h-full -rotate-90">
            <circle cx="80" cy="80" r="${radius}" fill="none" stroke="#f1f5f9" stroke-width="22" />
            ${segments
              .map(
                (s, idx) => `
              <circle cx="80" cy="80" r="${radius}" fill="none" stroke="${s.color}" stroke-width="22"
                stroke-dasharray="${s.dash.toFixed(2)} ${circumference.toFixed(2)}"
                stroke-dashoffset="${(-s.offset).toFixed(2)}"
                class="donut-seg cursor-pointer hover:opacity-80 transition-opacity" data-idx="${idx}" />
            `
              )
              .join('')}
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span class="text-[10px] uppercase text-slate-400 font-semibold">Total Paid</span>
            <span class="text-sm font-extrabold text-slate-900">${formatBRL(total)}</span>
          </div>
        </div>
        <div class="flex-1 w-full space-y-2">
          ${segments
            .map(
              (s) => `
            <div class="flex items-center justify-between text-xs">
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${s.color}"></span>
                <span class="font-medium text-slate-700 capitalize">${s.type.replace(/_/g, ' ')}</span>
              </div>
              <div class="font-mono text-slate-800 font-semibold">${s.pct}% <span class="text-slate-400 font-normal">(${s.count})</span></div>
            </div>
          `
            )
            .join('')}
          <div class="pt-2 mt-2 border-t border-slate-100">
            <div class="text-[11px] font-semibold text-slate-500 mb-1">Installment Split</div>
            <div class="grid grid-cols-4 gap-1 text-center">
              ${Object.entries(installments)
                .map(
                  ([k, v]) => `
                <div class="bg-slate-50 rounded p-1 border border-slate-100">
                  <div class="text-[10px] text-slate-500">${k}</div>
                  <div class="text-xs font-bold text-slate-800">${v}</div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('.donut-seg').forEach((el) => {
      const s = segments[Number(el.getAttribute('data-idx'))];
      el.addEventListener('mousemove', (e) =>
        showTip(
          e,
          `<div class="font-bold capitalize">${s.type.replace(/_/g, ' ')}</div><div>Value: <strong>${formatBRL(s.value)} (${s.pct}%)</strong></div><div>Transactions: <strong>${s.count}</strong></div>`
        )
      );
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 4. Brazil Geo Coordinate Bubble Map (using geolocation lat/lng)
  function renderBrazilGeoMap(container, geoBubbles) {
    if (!geoBubbles || geoBubbles.length === 0) {
      container.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">No geo data available.</div>`;
      return;
    }

    // Brazil bounding box: lat [-34, 5], lng [-74, -34]
    const w = 420;
    const h = 300;
    const project = (lat, lng) => {
      const x = ((lng - -74) / (-33 - -74)) * (w - 40) + 20;
      const y = ((5 - lat) / (5 - -34)) * (h - 40) + 20;
      return { x, y };
    };

    // Approximate Brazil outline polygon in lat/lng for clear visual context
    const outlineCoords = [
      [5.2, -60.2], [2.0, -50.8], [-1.5, -48.5], [-3.7, -38.5], [-5.8, -35.2],
      [-12.9, -38.5], [-20.3, -40.3], [-22.9, -43.2], [-25.5, -48.5], [-33.7, -53.4],
      [-30.2, -57.6], [-22.0, -57.9], [-16.0, -60.0], [-10.0, -65.3], [-7.5, -73.8],
      [1.2, -69.8], [5.2, -60.2]
    ];
    const polyPts = outlineCoords
      .map(([la, ln]) => {
        const pt = project(la, ln);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

    const maxGmv = Math.max(...geoBubbles.map((g) => g.gmv), 1);

    const bubbles = geoBubbles
      .map((g, idx) => {
        const { x, y } = project(g.lat, g.lng);
        const r = Math.max(6, Math.min(26, Math.sqrt(g.gmv / maxGmv) * 26));
        return `
          <g class="geo-bubble cursor-pointer" data-idx="${idx}">
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#059669" fill-opacity="0.65" stroke="#065f46" stroke-width="1.5" />
            <text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#ffffff" pointer-events="none">${g.state}</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div class="md:col-span-7 bg-slate-50 rounded-xl border border-slate-200 p-2">
          <svg viewBox="0 0 ${w} ${h}" class="w-full h-auto">
            <polygon points="${polyPts}" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="1.8" stroke-linejoin="round" />
            ${bubbles}
          </svg>
        </div>
        <div class="md:col-span-5 space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
          ${geoBubbles
            .slice(0, 10)
            .map(
              (g) => `
            <div class="flex items-center justify-between text-xs p-1.5 rounded-lg bg-slate-50 border border-slate-100">
              <span class="font-bold text-slate-800">${g.state} <span class="font-normal text-slate-400">(${g.orders} ord)</span></span>
              <span class="font-mono font-semibold text-emerald-700">${formatBRL(g.gmv)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('.geo-bubble').forEach((el) => {
      const g = geoBubbles[Number(el.getAttribute('data-idx'))];
      const onTime = g.delivered > 0 ? ((g.onTime / g.delivered) * 100).toFixed(1) : '100';
      el.addEventListener('mousemove', (e) =>
        showTip(
          e,
          `<div class="font-bold text-emerald-300">State: ${g.state}</div><div>GMV: <strong>${formatBRL(g.gmv)}</strong></div><div>Orders: <strong>${g.orders}</strong></div><div>On-Time SLA: <strong>${onTime}%</strong></div>`
        )
      );
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 5. Delivery SLA vs Review Score Correlation Chart
  function renderDeliveryCorrelationChart(container, buckets) {
    const colors = ['#059669', '#f59e0b', '#dc2626'];
    container.innerHTML = `
      <div class="space-y-4">
        ${buckets
          .map((b, i) => {
            const pct = (b.avgScore / 5) * 100;
            return `
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div class="flex items-center justify-between text-xs mb-1.5">
                  <span class="font-bold text-slate-800">${b.label}</span>
                  <span class="font-mono font-bold" style="color:${colors[i]}">★ ${b.avgScore} / 5.0</span>
                </div>
                <div class="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all" style="width:${pct.toFixed(1)}%; background:${colors[i]}"></div>
                </div>
                <div class="flex justify-between text-[11px] text-slate-500 mt-1">
                  <span>${b.count} reviewed orders</span>
                  <span>${b.fiveStarPct}% gave 5 stars</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  return {
    renderTrendChart,
    renderHorizontalBarChart,
    renderDonutChart,
    renderBrazilGeoMap,
    renderDeliveryCorrelationChart
  };
})();
