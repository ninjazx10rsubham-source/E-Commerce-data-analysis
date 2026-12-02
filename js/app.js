/**
 * Main Application Bootstrapper
 * Initializes local IndexedDB Olist store, coordinates 3-pillar tab navigation
 * (FSD Storefront, DBMS Studio, Data Analysis), reactive updates, and UI toasts/modals.
 */

window.AppUI = (function () {
  let activeTab = 'storefront';

  function switchTab(tabName) {
    activeTab = tabName;

    document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      const isActive = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('bg-emerald-600', isActive);
      btn.classList.toggle('text-white', isActive);
      btn.classList.toggle('shadow-sm', isActive);
      btn.classList.toggle('text-slate-600', !isActive);
      btn.classList.toggle('hover:bg-slate-100', !isActive);
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabName}`);
    });

    renderActiveTab();
  }

  function renderActiveTab() {
    if (activeTab === 'storefront') window.StorefrontUI.render();
    else if (activeTab === 'dbms') window.DbmsUI.render();
    else if (activeTab === 'analytics') window.AnalyticsUI.render();
  }

  function updateStatusBadge() {
    const badge = document.getElementById('db-status-pill');
    if (!badge) return;
    const stats = window.OlistDB.getStats();
    const srcLabel = stats.dataSourceMode.includes('sql/') ? 'SQL Files' : 'Local SQL DB';
    badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span><span>${stats.totalRows.toLocaleString()} rows • ${srcLabel}</span>`;
  }

  function closeModal() {
    const modal = document.getElementById('app-modal');
    if (modal) modal.classList.add('hidden');
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      success: 'bg-emerald-900 text-emerald-50 border-emerald-700',
      error: 'bg-red-900 text-red-50 border-red-700',
      warning: 'bg-amber-900 text-amber-50 border-amber-700',
      info: 'bg-slate-900 text-slate-50 border-slate-700'
    };
    const item = document.createElement('div');
    item.className = `toast-item px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg max-w-sm ${colors[type] || colors.info}`;
    item.textContent = message;
    container.appendChild(item);

    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.25s ease';
      setTimeout(() => item.remove(), 260);
    }, 3400);
  }

  async function boot() {
    await window.OlistDB.init();
    updateStatusBadge();

    window.OlistDB.subscribe(() => {
      updateStatusBadge();
      renderActiveTab();
    });

    document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    document.getElementById('open-cart-btn').addEventListener('click', () => {
      window.StorefrontUI.openCartDrawer();
    });

    document.getElementById('app-modal').addEventListener('click', (e) => {
      if (e.target.id === 'app-modal') closeModal();
    });

    switchTab('storefront');
  }

  document.addEventListener('DOMContentLoaded', boot);

  return {
    switchTab,
    closeModal,
    toast
  };
})();
