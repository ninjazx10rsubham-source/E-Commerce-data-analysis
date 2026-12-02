/**
 * FSD Storefront Controller ("Mercado Brasil")
 * Provides Catalog Discovery, Product Detail Modal, Shopping Cart (localStorage),
 * Multi-table Relational Checkout, Order Lifecycle & Review Submission, and Seller CRUD.
 */

window.StorefrontUI = (function () {
  const CART_STORAGE_KEY = 'mercado_brasil_cart_v1';

  let state = {
    subView: 'catalog', // 'catalog' | 'orders' | 'seller'
    search: '',
    category: 'ALL',
    sellerState: 'ALL',
    sortBy: 'popular',
    pageSize: 12,
    currentPage: 1,
    cart: loadCart()
  };

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
    } catch {
      // ignore storage quota errors
    }
    updateCartBadge();
  }

  function formatBRL(val) {
    return `R$ ${Number(val || 0).toLocaleString('pt-BR', {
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

  function getCategoryMap() {
    const map = {};
    window.OlistDB.getTable('product_category_translation').forEach((c) => {
      map[c.product_category_name] = c.product_category_name_english;
    });
    return map;
  }

  function formatCategoryLabel(ptName, catMap) {
    const en = catMap[ptName] || ptName || 'uncategorized';
    return en.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  }

  // Enrich raw Olist product rows with computed ratings, order counts, average prices (for Kaggle imports)
  function getEnrichedProducts() {
    const products = window.OlistDB.getTable('products');
    const sellers = window.OlistDB.getTable('sellers');
    const orderItems = window.OlistDB.getTable('order_items');
    const orderReviews = window.OlistDB.getTable('order_reviews');
    const catMap = getCategoryMap();

    const sellerById = new Map(sellers.map((s) => [s.seller_id, s]));
    const reviewByOrder = new Map(orderReviews.map((r) => [r.order_id, r]));

    const statsByProduct = new Map();
    for (const oi of orderItems) {
      if (!statsByProduct.has(oi.product_id)) {
        statsByProduct.set(oi.product_id, {
          salesCount: 0,
          priceSum: 0,
          reviewScores: [],
          sellerId: oi.seller_id,
          reviews: []
        });
      }
      const st = statsByProduct.get(oi.product_id);
      st.salesCount += 1;
      st.priceSum += Number(oi.price || 0);
      if (!st.sellerId) st.sellerId = oi.seller_id;
      const rev = reviewByOrder.get(oi.order_id);
      if (rev) {
        st.reviewScores.push(Number(rev.review_score));
        if (rev.review_comment_message || rev.review_comment_title) {
          st.reviews.push(rev);
        }
      }
    }

    return products.map((p) => {
      const st = statsByProduct.get(p.product_id) || {
        salesCount: 0,
        priceSum: 0,
        reviewScores: [],
        sellerId: p.default_seller_id || (sellers[0] && sellers[0].seller_id),
        reviews: []
      };
      const seller = sellerById.get(p.default_seller_id || st.sellerId) || sellers[0] || {
        seller_id: 'unknown',
        seller_city: 'sao paulo',
        seller_state: 'SP',
        seller_name: 'Olist Seller'
      };
      const avgPrice = st.salesCount > 0 ? st.priceSum / st.salesCount : 99.9;
      const price = p.price_brl !== undefined ? Number(p.price_brl) : Number(avgPrice.toFixed(2));
      const avgRating =
        st.reviewScores.length > 0
          ? Number(
              (st.reviewScores.reduce((a, b) => a + b, 0) / st.reviewScores.length).toFixed(1)
            )
          : 4.5;

      const enCategory = formatCategoryLabel(p.product_category_name, catMap);
      const displayTitle =
        p.title || `${enCategory} #${String(p.product_id).slice(-6).toUpperCase()}`;

      return {
        ...p,
        displayTitle,
        enCategory,
        price,
        stock: p.stock_qty !== undefined ? Number(p.stock_qty) : 20,
        emoji: p.emoji || '📦',
        seller,
        salesCount: st.salesCount,
        avgRating,
        reviewCount: st.reviewScores.length,
        reviews: st.reviews
      };
    });
  }

  function calculateItemFreight(product, qty, destState = 'SP') {
    const weightKg = Math.max(0.2, Number(product.product_weight_g || 500) / 1000);
    const sameState = product.seller && product.seller.seller_state === destState;
    const base = sameState ? 12.9 : 22.5;
    const perKg = sameState ? 3.1 : 6.2;
    return Number(((base + weightKg * perKg) * (1 + (qty - 1) * 0.45)).toFixed(2));
  }

  function updateCartBadge() {
    const badge = document.getElementById('cart-count-badge');
    if (!badge) return;
    const totalQty = state.cart.reduce((sum, item) => sum + item.qty, 0);
    badge.textContent = totalQty;
    badge.classList.toggle('hidden', totalQty === 0);
  }

  function addToCart(productId, qty = 1) {
    const products = getEnrichedProducts();
    const prod = products.find((p) => p.product_id === productId);
    if (!prod) return;
    if (prod.stock <= 0) {
      window.AppUI.toast('This product is currently out of stock.', 'warning');
      return;
    }
    const existing = state.cart.find((c) => c.product_id === productId);
    if (existing) {
      existing.qty = Math.min(prod.stock, existing.qty + qty);
    } else {
      state.cart.push({ product_id: productId, qty: Math.min(prod.stock, qty) });
    }
    saveCart();
    renderCartDrawer();
    window.AppUI.toast(`Added "${prod.displayTitle}" to cart`, 'success');
  }

  function updateCartQty(productId, delta) {
    const item = state.cart.find((c) => c.product_id === productId);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) {
      state.cart = state.cart.filter((c) => c.product_id !== productId);
    }
    saveCart();
    renderCartDrawer();
  }

  function removeFromCart(productId) {
    state.cart = state.cart.filter((c) => c.product_id !== productId);
    saveCart();
    renderCartDrawer();
  }

  function openCartDrawer() {
    renderCartDrawer();
    document.getElementById('cart-drawer-backdrop').classList.remove('hidden');
    const panel = document.getElementById('cart-drawer-panel');
    panel.classList.remove('translate-x-full');
  }

  function closeCartDrawer() {
    document.getElementById('cart-drawer-panel').classList.add('translate-x-full');
    setTimeout(() => {
      document.getElementById('cart-drawer-backdrop').classList.add('hidden');
    }, 200);
  }

  function renderCartDrawer() {
    const body = document.getElementById('cart-drawer-body');
    const footer = document.getElementById('cart-drawer-footer');
    if (!body || !footer) return;

    const products = getEnrichedProducts();
    const prodMap = new Map(products.map((p) => [p.product_id, p]));

    // Prune invalid cart items
    state.cart = state.cart.filter((c) => prodMap.has(c.product_id));

    if (state.cart.length === 0) {
      body.innerHTML = `
        <div class="text-center py-16 px-4">
          <div class="text-5xl mb-3">🛒</div>
          <h4 class="text-base font-semibold text-slate-800">Your cart is empty</h4>
          <p class="text-sm text-slate-500 mt-1">Explore Brazilian products in the catalog and add items to test the local relational checkout.</p>
        </div>
      `;
      footer.innerHTML = '';
      return;
    }

    let subtotal = 0;
    let freightTotal = 0;

    body.innerHTML = state.cart
      .map((item) => {
        const p = prodMap.get(item.product_id);
        const lineSubtotal = p.price * item.qty;
        const lineFreight = calculateItemFreight(p, item.qty, 'SP');
        subtotal += lineSubtotal;
        freightTotal += lineFreight;

        return `
          <div class="flex gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div class="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-2xl shrink-0">
              ${escapeHTML(p.emoji)}
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-start justify-between gap-2">
                <h5 class="text-sm font-semibold text-slate-800 truncate">${escapeHTML(p.displayTitle)}</h5>
                <button onclick="StorefrontUI.removeFromCart('${escapeHTML(p.product_id)}')" class="text-xs text-slate-400 hover:text-red-600" title="Remove">✕</button>
              </div>
              <p class="text-xs text-slate-500">${escapeHTML(p.enCategory)} • ${escapeHTML(p.seller.seller_city)}, ${escapeHTML(p.seller.seller_state)}</p>
              <div class="flex items-center justify-between mt-2">
                <div class="inline-flex items-center border border-slate-300 rounded-lg bg-white">
                  <button onclick="StorefrontUI.updateCartQty('${escapeHTML(p.product_id)}', -1)" class="px-2 py-0.5 text-sm text-slate-600 hover:bg-slate-100">−</button>
                  <span class="px-2.5 text-xs font-semibold text-slate-800">${item.qty}</span>
                  <button onclick="StorefrontUI.updateCartQty('${escapeHTML(p.product_id)}', 1)" class="px-2 py-0.5 text-sm text-slate-600 hover:bg-slate-100">+</button>
                </div>
                <div class="text-right">
                  <div class="text-sm font-bold text-emerald-700">${formatBRL(lineSubtotal)}</div>
                  <div class="text-[11px] text-slate-400">+ ${formatBRL(lineFreight)} freight</div>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const grandTotal = subtotal + freightTotal;
    footer.innerHTML = `
      <div class="space-y-1.5 text-sm mb-4">
        <div class="flex justify-between text-slate-600">
          <span>Products Subtotal</span>
          <span>${formatBRL(subtotal)}</span>
        </div>
        <div class="flex justify-between text-slate-600">
          <span>Estimated Freight (SP base)</span>
          <span>${formatBRL(freightTotal)}</span>
        </div>
        <div class="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
          <span>Total</span>
          <span class="text-emerald-700">${formatBRL(grandTotal)}</span>
        </div>
      </div>
      <button onclick="StorefrontUI.openCheckoutModal()" class="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-sm transition">
        Proceed to Checkout →
      </button>
    `;
  }

  function openProductModal(productId) {
    const prod = getEnrichedProducts().find((p) => p.product_id === productId);
    if (!prod) return;

    const modal = document.getElementById('app-modal');
    const content = document.getElementById('app-modal-content');

    const reviewsHtml =
      prod.reviews.length > 0
        ? prod.reviews
            .slice(0, 5)
            .map(
              (r) => `
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div class="flex items-center justify-between text-xs mb-1">
              <span class="font-semibold text-amber-600">${'★'.repeat(r.review_score)}${'☆'.repeat(5 - r.review_score)} (${r.review_score}/5)</span>
              <span class="text-slate-400">${escapeHTML((r.review_creation_date || '').slice(0, 10))}</span>
            </div>
            ${r.review_comment_title ? `<div class="text-xs font-semibold text-slate-800">${escapeHTML(r.review_comment_title)}</div>` : ''}
            <p class="text-xs text-slate-600 mt-0.5">${escapeHTML(r.review_comment_message || 'Verified purchase')}</p>
          </div>
        `
            )
            .join('')
        : `<p class="text-xs text-slate-500 italic">No written review comments yet for this product.</p>`;

    content.innerHTML = `
      <div class="p-6 max-w-2xl w-full">
        <div class="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-4xl">
              ${escapeHTML(prod.emoji)}
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">${escapeHTML(prod.enCategory)}</span>
                <span class="text-xs text-slate-400 font-mono">${escapeHTML(prod.product_category_name)}</span>
              </div>
              <h3 class="text-xl font-bold text-slate-900 mt-1">${escapeHTML(prod.displayTitle)}</h3>
              <div class="text-xs text-slate-500 font-mono mt-0.5">product_id: ${escapeHTML(prod.product_id)}</div>
            </div>
          </div>
          <button onclick="AppUI.closeModal()" class="text-slate-400 hover:text-slate-700 text-xl leading-none">✕</button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-5 py-5">
          <div>
            <p class="text-sm text-slate-700 leading-relaxed">${escapeHTML(prod.description || 'Authentic Olist Brazilian marketplace item.')}</p>
            <div class="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div class="font-semibold text-slate-800 uppercase tracking-wide text-[11px]">Olist DBMS Attributes</div>
              <div class="grid grid-cols-2 gap-2 text-slate-600">
                <div>Weight: <strong class="text-slate-800">${prod.product_weight_g || 0} g</strong></div>
                <div>Photos: <strong class="text-slate-800">${prod.product_photos_qty || 1}</strong></div>
                <div>Dimensions: <strong class="text-slate-800">${prod.product_length_cm || 0}×${prod.product_height_cm || 0}×${prod.product_width_cm || 0} cm</strong></div>
                <div>Orders Sold: <strong class="text-slate-800">${prod.salesCount}</strong></div>
              </div>
              <div class="pt-2 border-t border-slate-200 text-slate-600">
                Seller: <strong class="text-slate-800">${escapeHTML(prod.seller.seller_name || prod.seller.seller_id)}</strong>
                (<span class="capitalize">${escapeHTML(prod.seller.seller_city)}</span>, ${escapeHTML(prod.seller.seller_state)})
              </div>
            </div>
          </div>

          <div class="flex flex-col justify-between">
            <div class="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div class="flex items-baseline justify-between">
                <span class="text-2xl font-extrabold text-emerald-700">${formatBRL(prod.price)}</span>
                <span class="text-xs font-semibold text-amber-600">★ ${prod.avgRating} (${prod.reviewCount} reviews)</span>
              </div>
              <p class="text-xs text-slate-600 mt-1">In stock: <strong>${prod.stock} units</strong> • Up to 12x on credit card</p>
              <button onclick="StorefrontUI.addToCart('${escapeHTML(prod.product_id)}'); AppUI.closeModal();" class="mt-4 w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm transition">
                Add to Shopping Cart
              </button>
            </div>

            <div class="mt-4">
              <h4 class="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Customer Reviews (order_reviews)</h4>
              <div class="space-y-2 max-h-44 overflow-y-auto pr-1">
                ${reviewsHtml}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
  }

  function openCheckoutModal() {
    closeCartDrawer();
    const customers = window.OlistDB.getTable('customers');
    const products = getEnrichedProducts();
    const prodMap = new Map(products.map((p) => [p.product_id, p]));

    const modal = document.getElementById('app-modal');
    const content = document.getElementById('app-modal-content');

    const customerOptions = customers
      .slice(0, 40)
      .map(
        (c) =>
          `<option value="${escapeHTML(c.customer_id)}">${escapeHTML(c.customer_name || c.customer_id)} — ${escapeHTML(c.customer_city)}, ${escapeHTML(c.customer_state)} (${escapeHTML(c.customer_zip_code_prefix)})</option>`
      )
      .join('');

    const subtotal = state.cart.reduce(
      (sum, i) => sum + (prodMap.get(i.product_id)?.price || 0) * i.qty,
      0
    );

    content.innerHTML = `
      <div class="p-6 max-w-xl w-full">
        <div class="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
          <div>
            <h3 class="text-lg font-bold text-slate-900">Local Relational Checkout</h3>
            <p class="text-xs text-slate-500">Writes directly to IndexedDB tables: orders, order_items, order_payments, customers & products</p>
          </div>
          <button onclick="AppUI.closeModal()" class="text-slate-400 hover:text-slate-700 text-xl">✕</button>
        </div>

        <form id="checkout-form" class="space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Customer Mode</label>
            <div class="grid grid-cols-2 gap-2">
              <label class="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer text-xs font-medium has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input type="radio" name="customerMode" value="existing" checked class="accent-emerald-600" />
                Existing Customer
              </label>
              <label class="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer text-xs font-medium has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input type="radio" name="customerMode" value="new" class="accent-emerald-600" />
                Register New Customer
              </label>
            </div>
          </div>

          <div id="existing-customer-box">
            <label class="block text-xs font-semibold text-slate-700 mb-1">Select Brazilian Customer</label>
            <select id="checkout-customer-id" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              ${customerOptions}
            </select>
          </div>

          <div id="new-customer-box" class="hidden grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div class="col-span-2">
              <label class="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input id="new-cust-name" type="text" placeholder="e.g. Lucas Andrade" class="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">Brazilian City</label>
              <input id="new-cust-city" type="text" placeholder="e.g. sao paulo" class="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">State (UF)</label>
                <select id="new-cust-state" class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="SP">SP</option><option value="RJ">RJ</option><option value="MG">MG</option>
                  <option value="RS">RS</option><option value="PR">PR</option><option value="SC">SC</option>
                  <option value="BA">BA</option><option value="DF">DF</option><option value="PE">PE</option>
                  <option value="CE">CE</option><option value="GO">GO</option><option value="AM">AM</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">CEP Prefix</label>
                <input id="new-cust-zip" type="text" maxlength="5" value="01310" class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg" />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
              <select id="checkout-payment-type" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="credit_card">Credit Card (Cartao de Credito)</option>
                <option value="boleto">Boleto Bancario</option>
                <option value="debit_card">Debit Card</option>
                <option value="voucher">Voucher</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Installments</label>
              <select id="checkout-installments" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="1">1x (Full)</option>
                <option value="2">2x interest-free</option>
                <option value="3">3x interest-free</option>
                <option value="6">6x interest-free</option>
                <option value="12">12x</option>
              </select>
            </div>
          </div>

          <div id="checkout-summary-box" class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm space-y-1">
            <div class="flex justify-between text-slate-600">
              <span>Items Subtotal (${state.cart.reduce((s, i) => s + i.qty, 0)} units)</span>
              <span>${formatBRL(subtotal)}</span>
            </div>
            <div class="flex justify-between text-slate-600">
              <span>Calculated Freight</span>
              <span id="checkout-freight-val">...</span>
            </div>
            <div class="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-emerald-200">
              <span>Order Total</span>
              <span id="checkout-grand-total" class="text-emerald-700">...</span>
            </div>
          </div>

          <button type="submit" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-sm transition">
            Confirm & Commit Relational Order
          </button>
        </form>
      </div>
    `;

    modal.classList.remove('hidden');

    const updateSummaryTotals = () => {
      const mode = document.querySelector('input[name="customerMode"]:checked').value;
      let destState = 'SP';
      if (mode === 'existing') {
        const cid = document.getElementById('checkout-customer-id').value;
        const cust = customers.find((c) => c.customer_id === cid);
        if (cust) destState = cust.customer_state;
      } else {
        destState = document.getElementById('new-cust-state').value;
      }
      const freight = state.cart.reduce((sum, item) => {
        const p = prodMap.get(item.product_id);
        return sum + (p ? calculateItemFreight(p, item.qty, destState) : 0);
      }, 0);
      document.getElementById('checkout-freight-val').textContent = formatBRL(freight);
      document.getElementById('checkout-grand-total').textContent = formatBRL(subtotal + freight);
    };

    document.querySelectorAll('input[name="customerMode"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const isNew = e.target.value === 'new';
        document.getElementById('existing-customer-box').classList.toggle('hidden', isNew);
        document.getElementById('new-customer-box').classList.toggle('hidden', !isNew);
        updateSummaryTotals();
      });
    });

    document.getElementById('checkout-customer-id').addEventListener('change', updateSummaryTotals);
    document.getElementById('new-cust-state').addEventListener('change', updateSummaryTotals);
    document.getElementById('checkout-payment-type').addEventListener('change', (e) => {
      const instEl = document.getElementById('checkout-installments');
      if (e.target.value !== 'credit_card') {
        instEl.value = '1';
        instEl.disabled = true;
      } else {
        instEl.disabled = false;
      }
    });

    updateSummaryTotals();

    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await processCheckout(prodMap);
    });
  }

  function formatNowTimestamp(offsetDays = 0) {
    const d = new Date(Date.now() + offsetDays * 86400 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  async function processCheckout(prodMap) {
    try {
      const mode = document.querySelector('input[name="customerMode"]:checked').value;
      let customerId = document.getElementById('checkout-customer-id').value;
      let destState = 'SP';

      if (mode === 'new') {
        const name = document.getElementById('new-cust-name').value.trim() || 'Novo Cliente';
        const city = (document.getElementById('new-cust-city').value.trim() || 'sao paulo').toLowerCase();
        destState = document.getElementById('new-cust-state').value;
        const zip = document.getElementById('new-cust-zip').value.trim() || '01310';
        const randHex = Math.random().toString(16).slice(2, 10);
        customerId = `cust_live_${randHex}`;

        await window.OlistDB.insertRow(
          'customers',
          {
            customer_id: customerId,
            customer_unique_id: `uniq_live_${randHex}`,
            customer_zip_code_prefix: zip,
            customer_city: city,
            customer_state: destState,
            customer_name: name
          },
          { silent: true }
        );
      } else {
        const cust = window.OlistDB.getTable('customers').find((c) => c.customer_id === customerId);
        if (cust) destState = cust.customer_state;
      }

      const orderId = `ord_live_${Date.now().toString(36)}`;
      const nowStr = formatNowTimestamp(0);
      const estStr = formatNowTimestamp(9);
      const shipLimitStr = formatNowTimestamp(3);

      await window.OlistDB.insertRow(
        'orders',
        {
          order_id: orderId,
          customer_id: customerId,
          order_status: 'approved',
          order_purchase_timestamp: nowStr,
          order_approved_at: nowStr,
          order_delivered_carrier_date: '',
          order_delivered_customer_date: '',
          order_estimated_delivery_date: estStr
        },
        { silent: true }
      );

      let grandTotal = 0;
      let seq = 1;
      for (const item of state.cart) {
        const p = prodMap.get(item.product_id);
        if (!p) continue;
        const freightPerUnit = Number((calculateItemFreight(p, item.qty, destState) / item.qty).toFixed(2));
        for (let q = 0; q < item.qty; q++) {
          await window.OlistDB.insertRow(
            'order_items',
            {
              order_id: orderId,
              order_item_id: seq++,
              product_id: p.product_id,
              seller_id: p.seller.seller_id,
              shipping_limit_date: shipLimitStr,
              price: p.price,
              freight_value: freightPerUnit
            },
            { silent: true }
          );
          grandTotal += p.price + freightPerUnit;
        }
        await window.OlistDB.updateRows(
          'products',
          (row) => row.product_id === p.product_id,
          (row) => ({ ...row, stock_qty: Math.max(0, Number(row.stock_qty ?? 20) - item.qty) }),
          { silent: true }
        );
      }

      const payType = document.getElementById('checkout-payment-type').value;
      const installments = Number(document.getElementById('checkout-installments').value || 1);

      await window.OlistDB.insertRow(
        'order_payments',
        {
          order_id: orderId,
          payment_sequential: 1,
          payment_type: payType,
          payment_installments: installments,
          payment_value: Number(grandTotal.toFixed(2))
        },
        { silent: false } // Triggers reactive refresh across all tabs!
      );

      state.cart = [];
      saveCart();
      window.AppUI.closeModal();
      state.subView = 'orders';
      render();
      window.AppUI.toast(`Order ${orderId} committed to local OlistDB!`, 'success');
    } catch (err) {
      window.AppUI.toast(err.message, 'error');
    }
  }

  async function advanceOrderStatus(orderId, newStatus) {
    const nowStr = formatNowTimestamp(0);
    await window.OlistDB.updateRows(
      'orders',
      (r) => r.order_id === orderId,
      (r) => ({
        ...r,
        order_status: newStatus,
        order_delivered_carrier_date:
          newStatus === 'shipped' || newStatus === 'delivered'
            ? r.order_delivered_carrier_date || nowStr
            : r.order_delivered_carrier_date,
        order_delivered_customer_date: newStatus === 'delivered' ? nowStr : r.order_delivered_customer_date
      })
    );
    window.AppUI.toast(`Order ${orderId} updated to "${newStatus}"`, 'success');
  }

  function openReviewModal(orderId) {
    const modal = document.getElementById('app-modal');
    const content = document.getElementById('app-modal-content');
    content.innerHTML = `
      <div class="p-6 max-w-md w-full">
        <div class="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
          <h3 class="text-lg font-bold text-slate-900">Write Order Review</h3>
          <button onclick="AppUI.closeModal()" class="text-slate-400 hover:text-slate-700 text-xl">✕</button>
        </div>
        <form id="review-submit-form" class="space-y-4">
          <div class="text-xs font-mono text-slate-500">order_id: ${escapeHTML(orderId)}</div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Rating (1–5 Stars)</label>
            <select id="rev-score" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="5">★★★★★ (5 - Excelente)</option>
              <option value="4">★★★★☆ (4 - Muito bom)</option>
              <option value="3">★★★☆☆ (3 - Regular)</option>
              <option value="2">★★☆☆☆ (2 - Ruim)</option>
              <option value="1">★☆☆☆☆ (1 - Pessimo)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Review Title</label>
            <input id="rev-title" type="text" required placeholder="e.g. Entrega super rapida!" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Comment Message</label>
            <textarea id="rev-msg" rows="3" required placeholder="Share your delivery & product feedback..." class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"></textarea>
          </div>
          <button type="submit" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm">
            Insert into order_reviews
          </button>
        </form>
      </div>
    `;
    modal.classList.remove('hidden');

    document.getElementById('review-submit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const nowStr = formatNowTimestamp(0);
        await window.OlistDB.insertRow('order_reviews', {
          review_id: `rev_live_${Date.now().toString(36)}`,
          order_id: orderId,
          review_score: Number(document.getElementById('rev-score').value),
          review_comment_title: document.getElementById('rev-title').value.trim(),
          review_comment_message: document.getElementById('rev-msg').value.trim(),
          review_creation_date: nowStr,
          review_answer_timestamp: nowStr
        });
        window.AppUI.closeModal();
        window.AppUI.toast('Review saved to order_reviews!', 'success');
      } catch (err) {
        window.AppUI.toast(err.message, 'error');
      }
    });
  }

  function renderCatalogView(container) {
    const allProducts = getEnrichedProducts();
    const catMap = getCategoryMap();

    const categories = Array.from(
      new Set(allProducts.map((p) => p.product_category_name).filter(Boolean))
    ).sort();
    const states = Array.from(
      new Set(allProducts.map((p) => p.seller?.seller_state).filter(Boolean))
    ).sort();

    // Filter
    const q = state.search.trim().toLowerCase();
    let filtered = allProducts.filter((p) => {
      if (state.category !== 'ALL' && p.product_category_name !== state.category) return false;
      if (state.sellerState !== 'ALL' && p.seller?.seller_state !== state.sellerState) return false;
      if (q) {
        const hay = `${p.displayTitle} ${p.enCategory} ${p.product_category_name} ${p.product_id} ${p.seller?.seller_city} ${p.seller?.seller_state} ${p.seller?.seller_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort
    if (state.sortBy === 'price_asc') filtered.sort((a, b) => a.price - b.price);
    else if (state.sortBy === 'price_desc') filtered.sort((a, b) => b.price - a.price);
    else if (state.sortBy === 'rating') filtered.sort((a, b) => b.avgRating - a.avgRating);
    else filtered.sort((a, b) => b.salesCount - a.salesCount);

    const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
    if (state.currentPage > totalPages) state.currentPage = 1;
    const paged = filtered.slice(
      (state.currentPage - 1) * state.pageSize,
      state.currentPage * state.pageSize
    );

    container.innerHTML = `
      <div class="surface-card p-4 mb-6">
        <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div class="md:col-span-5 relative">
            <span class="absolute left-3 top-2.5 text-slate-400">🔍</span>
            <input id="sf-search-input" type="text" value="${escapeHTML(state.search)}"
              placeholder="Search Brazilian products, categories, cities, IDs..."
              class="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div class="md:col-span-3">
            <select id="sf-cat-select" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white">
              <option value="ALL">All Categories (${categories.length})</option>
              ${categories
                .map(
                  (c) =>
                    `<option value="${escapeHTML(c)}" ${state.category === c ? 'selected' : ''}>${escapeHTML(formatCategoryLabel(c, catMap))}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="md:col-span-2">
            <select id="sf-state-select" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white">
              <option value="ALL">All Seller States</option>
              ${states
                .map(
                  (s) =>
                    `<option value="${escapeHTML(s)}" ${state.sellerState === s ? 'selected' : ''}>Seller: ${escapeHTML(s)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="md:col-span-2">
            <select id="sf-sort-select" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white">
              <option value="popular" ${state.sortBy === 'popular' ? 'selected' : ''}>Most Ordered</option>
              <option value="rating" ${state.sortBy === 'rating' ? 'selected' : ''}>Top Rated</option>
              <option value="price_asc" ${state.sortBy === 'price_asc' ? 'selected' : ''}>Price: Low → High</option>
              <option value="price_desc" ${state.sortBy === 'price_desc' ? 'selected' : ''}>Price: High → Low</option>
            </select>
          </div>
        </div>
        <div class="flex items-center justify-between mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
          <span>Showing <strong>${paged.length}</strong> of <strong>${filtered.length}</strong> products from local Olist <code class="bg-slate-100 px-1.5 py-0.5 rounded">products</code> table</span>
          ${state.category !== 'ALL' || state.sellerState !== 'ALL' || state.search ? `<button id="sf-clear-filters" class="text-emerald-700 font-semibold hover:underline">Clear Filters</button>` : ''}
        </div>
      </div>

      ${
        paged.length === 0
          ? `<div class="surface-card p-12 text-center text-slate-500">No products match your filters.</div>`
          : `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              ${paged
                .map(
                  (p) => `
                <div class="surface-card product-card flex flex-col justify-between overflow-hidden">
                  <div class="p-4 cursor-pointer" onclick="StorefrontUI.openProductModal('${escapeHTML(p.product_id)}')">
                    <div class="flex items-start justify-between gap-2 mb-3">
                      <div class="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-2xl">
                        ${escapeHTML(p.emoji)}
                      </div>
                      <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                        ${escapeHTML(p.seller?.seller_state || 'BR')}
                      </span>
                    </div>
                    <div class="text-[11px] font-semibold text-emerald-700 uppercase tracking-wide mb-1">${escapeHTML(p.enCategory)}</div>
                    <h3 class="text-sm font-bold text-slate-900 line-clamp-2 min-h-[2.5rem]">${escapeHTML(p.displayTitle)}</h3>
                    <div class="flex items-center gap-2 mt-2 text-xs">
                      <span class="text-amber-500 font-semibold">★ ${p.avgRating}</span>
                      <span class="text-slate-400">(${p.reviewCount} reviews • ${p.salesCount} sold)</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-1 truncate capitalize">
                      Seller: ${escapeHTML(p.seller?.seller_name || p.seller?.seller_city || 'Olist')}
                    </div>
                  </div>
                  <div class="px-4 py-3 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      <div class="text-base font-extrabold text-slate-900">${formatBRL(p.price)}</div>
                      <div class="text-[11px] ${p.stock > 0 ? 'text-emerald-600' : 'text-red-500'} font-medium">
                        ${p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}
                      </div>
                    </div>
                    <button onclick="StorefrontUI.addToCart('${escapeHTML(p.product_id)}')"
                      class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm transition">
                      + Add
                    </button>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>`
      }

      ${
        totalPages > 1
          ? `<div class="flex items-center justify-center gap-2 mt-6">
              <button ${state.currentPage <= 1 ? 'disabled' : ''} onclick="StorefrontUI.setPage(${state.currentPage - 1})" class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">← Prev</button>
              <span class="text-xs text-slate-600 px-2">Page ${state.currentPage} of ${totalPages}</span>
              <button ${state.currentPage >= totalPages ? 'disabled' : ''} onclick="StorefrontUI.setPage(${state.currentPage + 1})" class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">Next →</button>
            </div>`
          : ''
      }
    `;

    document.getElementById('sf-search-input').addEventListener('input', (e) => {
      state.search = e.target.value;
      state.currentPage = 1;
      renderCatalogView(container);
      // Restore focus & cursor
      const inp = document.getElementById('sf-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    document.getElementById('sf-cat-select').addEventListener('change', (e) => {
      state.category = e.target.value;
      state.currentPage = 1;
      renderCatalogView(container);
    });
    document.getElementById('sf-state-select').addEventListener('change', (e) => {
      state.sellerState = e.target.value;
      state.currentPage = 1;
      renderCatalogView(container);
    });
    document.getElementById('sf-sort-select').addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderCatalogView(container);
    });
    const clearBtn = document.getElementById('sf-clear-filters');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.search = '';
        state.category = 'ALL';
        state.sellerState = 'ALL';
        state.currentPage = 1;
        renderCatalogView(container);
      });
    }
  }

  function renderOrdersView(container) {
    const orders = [...window.OlistDB.getTable('orders')].sort((a, b) =>
      String(b.order_purchase_timestamp).localeCompare(String(a.order_purchase_timestamp))
    );
    const customers = new Map(window.OlistDB.getTable('customers').map((c) => [c.customer_id, c]));
    const items = window.OlistDB.getTable('order_items');
    const payments = window.OlistDB.getTable('order_payments');
    const reviews = new Map(window.OlistDB.getTable('order_reviews').map((r) => [r.order_id, r]));

    const statusBadge = (st) => {
      const colors = {
        delivered: 'bg-emerald-100 text-emerald-800',
        shipped: 'bg-blue-100 text-blue-800',
        approved: 'bg-amber-100 text-amber-800',
        invoiced: 'bg-indigo-100 text-indigo-800',
        canceled: 'bg-red-100 text-red-800'
      };
      return `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${colors[st] || 'bg-slate-100 text-slate-700'}">${escapeHTML(st)}</span>`;
    };

    container.innerHTML = `
      <div class="surface-card overflow-hidden">
        <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-slate-900">Orders & Fulfillment Tracker</h3>
            <p class="text-xs text-slate-500">Showing latest 25 of ${orders.length} relational orders (joined across orders, customers, order_items, order_payments & order_reviews)</p>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th class="px-4 py-3">Order ID</th>
                <th class="px-4 py-3">Customer</th>
                <th class="px-4 py-3">Purchased</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3">Payment</th>
                <th class="px-4 py-3">Total (R$)</th>
                <th class="px-4 py-3">Review</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${orders
                .slice(0, 25)
                .map((o) => {
                  const cust = customers.get(o.customer_id);
                  const oItems = items.filter((i) => i.order_id === o.order_id);
                  const oPays = payments.filter((p) => p.order_id === o.order_id);
                  const totalPaid = oPays.reduce((s, p) => s + Number(p.payment_value || 0), 0);
                  const payLabel = oPays.map((p) => `${p.payment_type} (${p.payment_installments}x)`).join(' + ');
                  const rev = reviews.get(o.order_id);

                  return `
                    <tr class="hover:bg-slate-50">
                      <td class="px-4 py-3 font-mono font-semibold text-slate-800">${escapeHTML(o.order_id)}</td>
                      <td class="px-4 py-3">
                        <div class="font-medium text-slate-800">${escapeHTML(cust?.customer_name || o.customer_id)}</div>
                        <div class="text-slate-400 capitalize">${escapeHTML(cust?.customer_city || '')}, ${escapeHTML(cust?.customer_state || '')}</div>
                      </td>
                      <td class="px-4 py-3 text-slate-600">${escapeHTML((o.order_purchase_timestamp || '').slice(0, 16))}</td>
                      <td class="px-4 py-3">${statusBadge(o.order_status)}</td>
                      <td class="px-4 py-3 text-slate-600">${escapeHTML(payLabel || '—')}</td>
                      <td class="px-4 py-3 font-bold text-emerald-700">${formatBRL(totalPaid)} <span class="font-normal text-slate-400">(${oItems.length} item)</span></td>
                      <td class="px-4 py-3">
                        ${
                          rev
                            ? `<span class="text-amber-500 font-semibold">${'★'.repeat(rev.review_score)}</span>`
                            : `<span class="text-slate-400">Pending</span>`
                        }
                      </td>
                      <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                        ${
                          o.order_status === 'approved' || o.order_status === 'invoiced'
                            ? `<button onclick="StorefrontUI.advanceOrderStatus('${escapeHTML(o.order_id)}', 'shipped')" class="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold">Ship</button>`
                            : ''
                        }
                        ${
                          o.order_status === 'shipped'
                            ? `<button onclick="StorefrontUI.advanceOrderStatus('${escapeHTML(o.order_id)}', 'delivered')" class="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold">Deliver</button>`
                            : ''
                        }
                        ${
                          !rev
                            ? `<button onclick="StorefrontUI.openReviewModal('${escapeHTML(o.order_id)}')" class="px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold">+ Review</button>`
                            : ''
                        }
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSellerView(container) {
    const sellers = window.OlistDB.getTable('sellers');
    const categories = window.OlistDB.getTable('product_category_translation');
    const products = getEnrichedProducts();

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-5 surface-card p-5">
          <h3 class="text-base font-bold text-slate-900 mb-1">Publish New Product (Seller CRUD)</h3>
          <p class="text-xs text-slate-500 mb-4">Inserts a new normalized record into <code class="bg-slate-100 px-1 rounded">products</code> with category FK validation.</p>
          <form id="seller-add-product-form" class="space-y-3 text-sm">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Product Title</label>
              <input id="sp-title" type="text" required placeholder="e.g. Cafeteira Expresso Inox" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Category (Olist FK)</label>
                <select id="sp-cat" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs">
                  ${categories
                    .map(
                      (c) =>
                        `<option value="${escapeHTML(c.product_category_name)}">${escapeHTML(c.product_category_name_english)} (${escapeHTML(c.product_category_name)})</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Seller</label>
                <select id="sp-seller" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs">
                  ${sellers
                    .map(
                      (s) =>
                        `<option value="${escapeHTML(s.seller_id)}">${escapeHTML(s.seller_name || s.seller_id)} (${escapeHTML(s.seller_state)})</option>`
                    )
                    .join('')}
                </select>
              </div>
            </div>
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Price (R$)</label>
                <input id="sp-price" type="number" step="0.01" min="1" value="149.90" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Stock Qty</label>
                <input id="sp-stock" type="number" min="1" value="25" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Weight (g)</label>
                <input id="sp-weight" type="number" min="50" value="850" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div class="grid grid-cols-4 gap-2">
              <div>
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Length cm</label>
                <input id="sp-l" type="number" value="25" class="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
              </div>
              <div>
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Height cm</label>
                <input id="sp-h" type="number" value="12" class="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
              </div>
              <div>
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Width cm</label>
                <input id="sp-w" type="number" value="18" class="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
              </div>
              <div>
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Icon</label>
                <input id="sp-emoji" type="text" value="🛍️" class="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs text-center" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <textarea id="sp-desc" rows="2" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs" placeholder="Product details in Portuguese or English..."></textarea>
            </div>
            <button type="submit" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm">
              + Insert Product into Local DB
            </button>
          </form>
        </div>

        <div class="lg:col-span-7 surface-card overflow-hidden">
          <div class="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="text-base font-bold text-slate-900">Marketplace Inventory (${products.length} Products)</h3>
              <p class="text-xs text-slate-500">Live view from <code class="bg-slate-100 px-1 rounded">products</code> & <code class="bg-slate-100 px-1 rounded">sellers</code></p>
            </div>
          </div>
          <div class="overflow-x-auto max-h-[500px] overflow-y-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-600 uppercase text-[11px] sticky top-0 border-b border-slate-200">
                <tr>
                  <th class="px-4 py-2.5">Product</th>
                  <th class="px-4 py-2.5">Category</th>
                  <th class="px-4 py-2.5">Price (R$)</th>
                  <th class="px-4 py-2.5">Stock</th>
                  <th class="px-4 py-2.5">Sold</th>
                  <th class="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${products
                  .slice()
                  .reverse()
                  .map(
                    (p) => `
                  <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5">
                      <div class="font-semibold text-slate-800">${escapeHTML(p.emoji)} ${escapeHTML(p.displayTitle)}</div>
                      <div class="font-mono text-[10px] text-slate-400">${escapeHTML(p.product_id)}</div>
                    </td>
                    <td class="px-4 py-2.5 text-slate-600">${escapeHTML(p.enCategory)}</td>
                    <td class="px-4 py-2.5 font-semibold text-emerald-700">${formatBRL(p.price)}</td>
                    <td class="px-4 py-2.5">${p.stock}</td>
                    <td class="px-4 py-2.5">${p.salesCount}</td>
                    <td class="px-4 py-2.5 text-right">
                      <button onclick="StorefrontUI.deleteProduct('${escapeHTML(p.product_id)}')" class="text-red-600 hover:underline font-medium">Delete</button>
                    </td>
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

    document.getElementById('seller-add-product-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const title = document.getElementById('sp-title').value.trim();
        const desc = document.getElementById('sp-desc').value.trim() || title;
        const newProd = {
          product_id: `prod_live_${Date.now().toString(36)}`,
          product_category_name: document.getElementById('sp-cat').value,
          product_name_lenght: title.length,
          product_description_lenght: desc.length,
          product_photos_qty: 2,
          product_weight_g: Number(document.getElementById('sp-weight').value),
          product_length_cm: Number(document.getElementById('sp-l').value),
          product_height_cm: Number(document.getElementById('sp-h').value),
          product_width_cm: Number(document.getElementById('sp-w').value),
          title,
          description: desc,
          price_brl: Number(document.getElementById('sp-price').value),
          stock_qty: Number(document.getElementById('sp-stock').value),
          emoji: document.getElementById('sp-emoji').value.trim() || '🛍️',
          default_seller_id: document.getElementById('sp-seller').value
        };
        await window.OlistDB.insertRow('products', newProd);
        window.AppUI.toast(`Added "${title}" to local catalog!`, 'success');
      } catch (err) {
        window.AppUI.toast(err.message, 'error');
      }
    });
  }

  async function deleteProduct(productId) {
    try {
      await window.OlistDB.deleteRows('products', (r) => r.product_id === productId);
      window.AppUI.toast('Product deleted from local DB.', 'success');
    } catch (err) {
      window.AppUI.toast(err.message, 'error');
    }
  }

  function render() {
    const root = document.getElementById('storefront-root');
    if (!root) return;

    root.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 class="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <span>🛍️ Mercado Brasil</span>
            <span class="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">FSD Storefront</span>
          </h2>
          <p class="text-xs text-slate-500 mt-0.5">Full-stack local e-commerce powered by IndexedDB relational tables</p>
        </div>
        <div class="inline-flex bg-slate-200/70 p-1 rounded-xl gap-1">
          <button onclick="StorefrontUI.setSubView('catalog')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'catalog' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">Store Catalog</button>
          <button onclick="StorefrontUI.setSubView('orders')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'orders' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">Orders & Reviews</button>
          <button onclick="StorefrontUI.setSubView('seller')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${state.subView === 'seller' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">Seller Portal</button>
        </div>
      </div>
      <div id="storefront-subview"></div>
    `;

    const sub = document.getElementById('storefront-subview');
    if (state.subView === 'catalog') renderCatalogView(sub);
    else if (state.subView === 'orders') renderOrdersView(sub);
    else renderSellerView(sub);

    updateCartBadge();
  }

  return {
    render,
    setSubView: (v) => {
      state.subView = v;
      render();
    },
    setPage: (p) => {
      state.currentPage = p;
      render();
    },
    addToCart,
    updateCartQty,
    removeFromCart,
    openCartDrawer,
    closeCartDrawer,
    openProductModal,
    openCheckoutModal,
    advanceOrderStatus,
    openReviewModal,
    deleteProduct
  };
})();
