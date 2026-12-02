-- ============================================================================
-- Mercado Brasil — Olist Data Analysis & DBMS Lab Queries (MySQL 8.0+)
-- Run after 01_schema.sql and 02_seed_data.sql
-- ============================================================================

USE olist_ecommerce;

-- 1. Executive KPI Summary
SELECT
  COUNT(DISTINCT o.order_id) AS total_orders,
  ROUND(SUM(op.payment_value), 2) AS total_gmv_brl,
  ROUND(AVG(op.payment_value), 2) AS avg_order_value_brl,
  ROUND(AVG(r.review_score), 2) AS avg_review_score
FROM orders o
JOIN order_payments op ON o.order_id = op.order_id
LEFT JOIN order_reviews r ON o.order_id = r.order_id;

-- 2. Monthly GMV & Order Volume Trend
SELECT
  DATE_FORMAT(o.order_purchase_timestamp, '%Y-%m') AS order_month,
  COUNT(DISTINCT o.order_id) AS total_orders,
  ROUND(SUM(op.payment_value), 2) AS monthly_gmv
FROM orders o
JOIN order_payments op ON o.order_id = op.order_id
GROUP BY DATE_FORMAT(o.order_purchase_timestamp, '%Y-%m')
ORDER BY order_month ASC;

-- 3. Top Product Categories by Revenue (Using Translation Lookup)
SELECT * FROM vw_category_revenue
ORDER BY product_revenue DESC
LIMIT 10;

-- 4. State-by-State Sales & On-Time Delivery SLA (%)
SELECT
  c.customer_state,
  COUNT(DISTINCT o.order_id) AS total_orders,
  ROUND(SUM(op.payment_value), 2) AS state_gmv,
  ROUND(
    100.0 * SUM(CASE WHEN o.order_delivered_customer_date <= o.order_estimated_delivery_date THEN 1 ELSE 0 END)
    / NULLIF(SUM(CASE WHEN o.order_delivered_customer_date IS NOT NULL THEN 1 ELSE 0 END), 0),
    1
  ) AS on_time_pct
FROM orders o
JOIN customers c ON o.customer_id = c.customer_id
JOIN order_payments op ON o.order_id = op.order_id
GROUP BY c.customer_state
ORDER BY state_gmv DESC;

-- 5. Delivery Delay vs. Customer Review Score Correlation
SELECT
  CASE
    WHEN o.order_delivered_customer_date <= o.order_estimated_delivery_date THEN 'Early / On-Time'
    WHEN DATEDIFF(o.order_delivered_customer_date, o.order_estimated_delivery_date) BETWEEN 1 AND 3 THEN '1-3 Days Late'
    ELSE '4+ Days Late'
  END AS delivery_sla_bucket,
  COUNT(*) AS reviewed_orders,
  ROUND(AVG(r.review_score), 2) AS avg_review_score,
  ROUND(100.0 * SUM(CASE WHEN r.review_score = 5 THEN 1 ELSE 0 END) / COUNT(*), 1) AS five_star_pct
FROM orders o
JOIN order_reviews r ON o.order_id = r.order_id
WHERE o.order_delivered_customer_date IS NOT NULL
GROUP BY delivery_sla_bucket
ORDER BY avg_review_score DESC;

-- 6. Payment Method & Installment Analysis
SELECT
  payment_type,
  COUNT(*) AS transactions,
  ROUND(AVG(payment_installments), 2) AS avg_installments,
  ROUND(SUM(payment_value), 2) AS total_value_brl
FROM order_payments
GROUP BY payment_type
ORDER BY total_value_brl DESC;

-- 7. Top 10 Sellers Leaderboard
SELECT * FROM vw_seller_performance
ORDER BY total_gmv DESC
LIMIT 10;

-- 8. RFM Customer Segmentation (MySQL 8.0 CTE)
WITH max_dt AS (
  SELECT MAX(order_purchase_timestamp) AS ref_date FROM orders
),
rfm_base AS (
  SELECT
    c.customer_unique_id,
    MAX(c.customer_name) AS customer_name,
    MAX(c.customer_state) AS state,
    DATEDIFF((SELECT ref_date FROM max_dt), MAX(o.order_purchase_timestamp)) AS recency_days,
    COUNT(DISTINCT o.order_id) AS frequency,
    ROUND(SUM(op.payment_value), 2) AS monetary
  FROM customers c
  JOIN orders o ON c.customer_id = o.customer_id
  JOIN order_payments op ON o.order_id = op.order_id
  GROUP BY c.customer_unique_id
)
SELECT
  customer_unique_id,
  customer_name,
  state,
  recency_days,
  frequency,
  monetary,
  CASE
    WHEN frequency >= 3 AND recency_days <= 180 THEN 'Champions'
    WHEN frequency >= 2 AND monetary >= 350 THEN 'Loyal Customers'
    WHEN monetary >= 500 THEN 'Big Spenders'
    WHEN recency_days <= 90 THEN 'Recent Buyers'
    ELSE 'At Risk / One-Time'
  END AS rfm_segment
FROM rfm_base
ORDER BY monetary DESC
LIMIT 20;
