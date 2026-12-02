/**
 * Olist Data Analysis Engine
 * Computes real-time business intelligence, delivery SLA correlations,
 * geo distributions, payment behavior, and RFM customer segmentation
 * directly from local OlistDB relational tables.
 */

window.OlistAnalytics = (function () {
  function parseDateMs(str) {
    if (!str) return null;
    const iso = String(str).trim().replace(' ', 'T');
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? null : ms;
  }

  function compute(filters = {}) {
    const orders = window.OlistDB.getTable('orders');
    const customers = window.OlistDB.getTable('customers');
    const orderItems = window.OlistDB.getTable('order_items');
    const payments = window.OlistDB.getTable('order_payments');
    const reviews = window.OlistDB.getTable('order_reviews');
    const products = window.OlistDB.getTable('products');
    const sellers = window.OlistDB.getTable('sellers');
    const catTrans = window.OlistDB.getTable('product_category_translation');
    const geo = window.OlistDB.getTable('geolocation');

    const custMap = new Map(customers.map((c) => [c.customer_id, c]));
    const prodMap = new Map(products.map((p) => [p.product_id, p]));
    const sellerMap = new Map(sellers.map((s) => [s.seller_id, s]));
    const catMap = new Map(
      catTrans.map((c) => [c.product_category_name, c.product_category_name_english])
    );
    const reviewMap = new Map(reviews.map((r) => [r.order_id, r]));

    // Index items and payments by order_id
    const itemsByOrder = new Map();
    for (const oi of orderItems) {
      if (!itemsByOrder.has(oi.order_id)) itemsByOrder.set(oi.order_id, []);
      itemsByOrder.get(oi.order_id).push(oi);
    }

    const paymentsByOrder = new Map();
    for (const p of payments) {
      if (!paymentsByOrder.has(p.order_id)) paymentsByOrder.set(p.order_id, []);
      paymentsByOrder.get(p.order_id).push(p);
    }

    // Filter orders
    const filteredOrders = orders.filter((o) => {
      if (filters.status && filters.status !== 'ALL' && o.order_status !== filters.status) {
        return false;
      }
      const cust = custMap.get(o.customer_id);
      if (filters.state && filters.state !== 'ALL' && cust?.customer_state !== filters.state) {
        return false;
      }
      if (filters.category && filters.category !== 'ALL') {
        const oItems = itemsByOrder.get(o.order_id) || [];
        const hasCat = oItems.some(
          (i) => prodMap.get(i.product_id)?.product_category_name === filters.category
        );
        if (!hasCat) return false;
      }
      return true;
    });

    // Aggregate metrics
    let totalGMV = 0;
    let totalProductRev = 0;
    let totalFreight = 0;
    let deliveredCount = 0;
    let onTimeCount = 0;
    let deliveryDaysSum = 0;
    let reviewSum = 0;
    let reviewCount = 0;

    const activeCustomers = new Set();
    const activeSellers = new Set();

    const monthlyMap = new Map();
    const categoryMap = new Map();
    const stateMap = new Map();
    const paymentTypeMap = new Map();
    const installmentBuckets = { '1x': 0, '2x–3x': 0, '4x–6x': 0, '7x–12x': 0 };
    const sellerPerfMap = new Map();

    // Delivery vs Review buckets
    const slaBuckets = {
      'Early / On-Time': { count: 0, scoreSum: 0, fiveStars: 0 },
      '1–3 Days Late': { count: 0, scoreSum: 0, fiveStars: 0 },
      '4+ Days Late': { count: 0, scoreSum: 0, fiveStars: 0 }
    };

    // RFM per customer_unique_id
    let maxOrderMs = 0;
    for (const o of filteredOrders) {
      const ms = parseDateMs(o.order_purchase_timestamp) || 0;
      if (ms > maxOrderMs) maxOrderMs = ms;
    }
    const rfmMap = new Map();

    for (const o of filteredOrders) {
      const cust = custMap.get(o.customer_id);
      const oItems = itemsByOrder.get(o.order_id) || [];
      const oPays = paymentsByOrder.get(o.order_id) || [];
      const rev = reviewMap.get(o.order_id);

      if (cust) activeCustomers.add(cust.customer_unique_id || cust.customer_id);

      let orderItemsPrice = 0;
      let orderFreight = 0;
      for (const oi of oItems) {
        const price = Number(oi.price || 0);
        const freight = Number(oi.freight_value || 0);
        orderItemsPrice += price;
        orderFreight += freight;
        activeSellers.add(oi.seller_id);

        // Category breakdown
        const prod = prodMap.get(oi.product_id);
        const rawCat = prod?.product_category_name || 'other';
        if (filters.category && filters.category !== 'ALL' && rawCat !== filters.category) continue;
        const enCat = (catMap.get(rawCat) || rawCat).replace(/_/g, ' ');
        if (!categoryMap.has(enCat)) {
          categoryMap.set(enCat, { name: enCat, revenue: 0, units: 0, freight: 0 });
        }
        const catEntry = categoryMap.get(enCat);
        catEntry.revenue += price;
        catEntry.units += 1;
        catEntry.freight += freight;

        // Seller breakdown
        const sel = sellerMap.get(oi.seller_id);
        const selKey = oi.seller_id;
        if (!sellerPerfMap.has(selKey)) {
          sellerPerfMap.set(selKey, {
            seller_id: selKey,
            name: sel?.seller_name || selKey,
            state: sel?.seller_state || 'BR',
            units: 0,
            gmv: 0,
            ratingSum: 0,
            ratingCount: 0,
            delivered: 0,
            onTime: 0
          });
        }
        const sp = sellerPerfMap.get(selKey);
        sp.units += 1;
        sp.gmv += price + freight;
        if (rev) {
          sp.ratingSum += Number(rev.review_score);
          sp.ratingCount += 1;
        }
      }

      const orderPayTotal =
        oPays.length > 0
          ? oPays.reduce((s, p) => s + Number(p.payment_value || 0), 0)
          : orderItemsPrice + orderFreight;

      totalProductRev += orderItemsPrice;
      totalFreight += orderFreight;
      totalGMV += orderPayTotal;

      // Monthly trend
      const ym = (o.order_purchase_timestamp || '').slice(0, 7) || 'Unknown';
      if (!monthlyMap.has(ym)) monthlyMap.set(ym, { month: ym, orders: 0, gmv: 0 });
      const mEntry = monthlyMap.get(ym);
      mEntry.orders += 1;
      mEntry.gmv += orderPayTotal;

      // State aggregation
      const st = cust?.customer_state || 'SP';
      if (!stateMap.has(st)) {
        stateMap.set(st, { state: st, orders: 0, gmv: 0, freight: 0, delivered: 0, onTime: 0 });
      }
      const stEntry = stateMap.get(st);
      stEntry.orders += 1;
      stEntry.gmv += orderPayTotal;
      stEntry.freight += orderFreight;

      // Payment aggregation
      for (const p of oPays) {
        const pt = p.payment_type || 'other';
        if (!paymentTypeMap.has(pt)) paymentTypeMap.set(pt, { type: pt, count: 0, value: 0 });
        const pe = paymentTypeMap.get(pt);
        pe.count += 1;
        pe.value += Number(p.payment_value || 0);

        const inst = Number(p.payment_installments || 1);
        if (inst <= 1) installmentBuckets['1x']++;
        else if (inst <= 3) installmentBuckets['2x–3x']++;
        else if (inst <= 6) installmentBuckets['4x–6x']++;
        else installmentBuckets['7x–12x']++;
      }

      // Delivery SLA & Review correlation
      const purchaseMs = parseDateMs(o.order_purchase_timestamp);
      const deliveredMs = parseDateMs(o.order_delivered_customer_date);
      const estMs = parseDateMs(o.order_estimated_delivery_date);

      if (deliveredMs && purchaseMs) {
        deliveredCount++;
        deliveryDaysSum += Math.max(0, (deliveredMs - purchaseMs) / 86400000);
        const delayDays = estMs ? (deliveredMs - estMs) / 86400000 : 0;
        const isOnTime = delayDays <= 0;
        if (isOnTime) onTimeCount++;
        stEntry.delivered++;
        if (isOnTime) stEntry.onTime++;

        oItems.forEach((oi) => {
          const sp = sellerPerfMap.get(oi.seller_id);
          if (sp) {
            sp.delivered++;
            if (isOnTime) sp.onTime++;
          }
        });

        if (rev) {
          const score = Number(rev.review_score);
          const bucketKey =
            delayDays <= 0
              ? 'Early / On-Time'
              : delayDays <= 3
                ? '1–3 Days Late'
                : '4+ Days Late';
          slaBuckets[bucketKey].count++;
          slaBuckets[bucketKey].scoreSum += score;
          if (score === 5) slaBuckets[bucketKey].fiveStars++;
        }
      }

      if (rev) {
        reviewSum += Number(rev.review_score);
        reviewCount++;
      }

      // RFM accumulation
      if (cust && purchaseMs) {
        const uid = cust.customer_unique_id || cust.customer_id;
        if (!rfmMap.has(uid)) {
          rfmMap.set(uid, {
            uid,
            name: cust.customer_name || uid,
            state: cust.customer_state,
            lastMs: purchaseMs,
            frequency: 0,
            monetary: 0
          });
        }
        const rfm = rfmMap.get(uid);
        if (purchaseMs > rfm.lastMs) rfm.lastMs = purchaseMs;
        rfm.frequency += 1;
        rfm.monetary += orderPayTotal;
      }
    }

    const monthlyTrend = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const topCategories = Array.from(categoryMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);
    const stateBreakdown = Array.from(stateMap.values()).sort((a, b) => b.gmv - a.gmv);
    const paymentMix = Array.from(paymentTypeMap.values()).sort((a, b) => b.value - a.value);

    const deliveryCorrelation = Object.entries(slaBuckets).map(([label, d]) => ({
      label,
      count: d.count,
      avgScore: d.count > 0 ? Number((d.scoreSum / d.count).toFixed(2)) : 0,
      fiveStarPct: d.count > 0 ? Number(((d.fiveStars / d.count) * 100).toFixed(1)) : 0
    }));

    // RFM Scoring & Segments
    const rfmCounts = {
      Champions: 0,
      'Loyal Customers': 0,
      'Big Spenders': 0,
      'Recent Buyers': 0,
      'At Risk / One-Time': 0
    };
    const rfmList = Array.from(rfmMap.values()).map((c) => {
      const recencyDays = Math.max(0, Math.round((maxOrderMs - c.lastMs) / 86400000));
      let segment = 'At Risk / One-Time';
      if (c.frequency >= 3 && recencyDays <= 180) segment = 'Champions';
      else if (c.frequency >= 2 && c.monetary >= 350) segment = 'Loyal Customers';
      else if (c.monetary >= 500) segment = 'Big Spenders';
      else if (recencyDays <= 90) segment = 'Recent Buyers';
      rfmCounts[segment]++;
      return { ...c, recencyDays, segment };
    });

    const sellerLeaderboard = Array.from(sellerPerfMap.values())
      .map((s) => ({
        ...s,
        avgRating: s.ratingCount > 0 ? Number((s.ratingSum / s.ratingCount).toFixed(2)) : 4.5,
        onTimePct: s.delivered > 0 ? Number(((s.onTime / s.delivered) * 100).toFixed(1)) : 100
      }))
      .sort((a, b) => b.gmv - a.gmv)
      .slice(0, 10);

    // Geo points aggregated by state centroid
    const stateCoords = new Map();
    for (const g of geo) {
      if (!stateCoords.has(g.geolocation_state)) {
        stateCoords.set(g.geolocation_state, {
          state: g.geolocation_state,
          latSum: 0,
          lngSum: 0,
          count: 0
        });
      }
      const sc = stateCoords.get(g.geolocation_state);
      sc.latSum += Number(g.geolocation_lat);
      sc.lngSum += Number(g.geolocation_lng);
      sc.count += 1;
    }

    const geoBubbles = stateBreakdown.map((sb) => {
      const sc = stateCoords.get(sb.state);
      return {
        ...sb,
        lat: sc ? sc.latSum / sc.count : -15.79,
        lng: sc ? sc.lngSum / sc.count : -47.88
      };
    });

    const orderCount = filteredOrders.length;
    return {
      kpis: {
        totalGMV,
        totalProductRev,
        totalFreight,
        orderCount,
        aov: orderCount > 0 ? totalGMV / orderCount : 0,
        freightRatio: totalGMV > 0 ? (totalFreight / totalGMV) * 100 : 0,
        onTimeRate: deliveredCount > 0 ? (onTimeCount / deliveredCount) * 100 : 0,
        avgDeliveryDays: deliveredCount > 0 ? deliveryDaysSum / deliveredCount : 0,
        avgReviewScore: reviewCount > 0 ? reviewSum / reviewCount : 0,
        reviewCount,
        uniqueCustomers: activeCustomers.size,
        activeSellers: activeSellers.size
      },
      monthlyTrend,
      topCategories,
      stateBreakdown,
      geoBubbles,
      paymentMix,
      installmentBuckets,
      deliveryCorrelation,
      rfmCounts,
      rfmTopCustomers: rfmList.sort((a, b) => b.monetary - a.monetary).slice(0, 8),
      sellerLeaderboard
    };
  }

  return { compute };
})();
