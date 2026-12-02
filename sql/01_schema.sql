-- ============================================================================
-- Mercado Brasil — Olist Brazilian E-Commerce Relational Database (MySQL 8.0+)
-- Compatible with MySQL Workbench, MySQL CLI, and XAMPP / phpMyAdmin
-- ============================================================================

CREATE DATABASE IF NOT EXISTS olist_ecommerce
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE olist_ecommerce;

-- Drop in reverse dependency order for clean re-runs
SET FOREIGN_KEY_CHECKS = 0;
DROP VIEW IF EXISTS vw_seller_performance;
DROP VIEW IF EXISTS vw_category_revenue;
DROP VIEW IF EXISTS vw_order_summary;
DROP TABLE IF EXISTS order_reviews;
DROP TABLE IF EXISTS order_payments;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS product_category_translation;
DROP TABLE IF EXISTS sellers;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS geolocation;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Geolocation
CREATE TABLE geolocation (
  geolocation_zip_code_prefix VARCHAR(10) NOT NULL,
  geolocation_lat             DECIMAL(10, 6) NOT NULL,
  geolocation_lng             DECIMAL(10, 6) NOT NULL,
  geolocation_city            VARCHAR(100) NOT NULL,
  geolocation_state           CHAR(2) NOT NULL,
  PRIMARY KEY (geolocation_zip_code_prefix),
  INDEX idx_geo_state (geolocation_state)
) ENGINE=InnoDB;

-- 2. Customers
CREATE TABLE customers (
  customer_id              VARCHAR(64) NOT NULL,
  customer_unique_id       VARCHAR(64) NOT NULL,
  customer_zip_code_prefix VARCHAR(10) NOT NULL,
  customer_city            VARCHAR(100) NOT NULL,
  customer_state           CHAR(2) NOT NULL,
  customer_name            VARCHAR(120) NULL,
  PRIMARY KEY (customer_id),
  INDEX idx_customer_unique (customer_unique_id),
  INDEX idx_customer_state (customer_state)
) ENGINE=InnoDB;

-- 3. Sellers
CREATE TABLE sellers (
  seller_id              VARCHAR(64) NOT NULL,
  seller_zip_code_prefix VARCHAR(10) NOT NULL,
  seller_city            VARCHAR(100) NOT NULL,
  seller_state           CHAR(2) NOT NULL,
  seller_name            VARCHAR(120) NULL,
  PRIMARY KEY (seller_id),
  INDEX idx_seller_state (seller_state)
) ENGINE=InnoDB;

-- 4. Product Category Name Translation
CREATE TABLE product_category_translation (
  product_category_name         VARCHAR(100) NOT NULL,
  product_category_name_english VARCHAR(100) NOT NULL,
  PRIMARY KEY (product_category_name)
) ENGINE=InnoDB;

-- 5. Products
CREATE TABLE products (
  product_id                 VARCHAR(64) NOT NULL,
  product_category_name      VARCHAR(100) NULL,
  product_name_lenght        INT NULL,
  product_description_lenght INT NULL,
  product_photos_qty         INT NULL,
  product_weight_g           INT NULL,
  product_length_cm          INT NULL,
  product_height_cm          INT NULL,
  product_width_cm           INT NULL,
  title                      VARCHAR(200) NULL,
  description                TEXT NULL,
  price_brl                  DECIMAL(10, 2) NULL,
  stock_qty                  INT DEFAULT 20,
  emoji                      VARCHAR(16) NULL,
  default_seller_id          VARCHAR(64) NULL,
  PRIMARY KEY (product_id),
  INDEX idx_product_category (product_category_name),
  CONSTRAINT fk_products_category
    FOREIGN KEY (product_category_name)
    REFERENCES product_category_translation (product_category_name)
    ON UPDATE CASCADE
    ON DELETE SET NULL
) ENGINE=InnoDB;

-- 6. Orders
CREATE TABLE orders (
  order_id                      VARCHAR(64) NOT NULL,
  customer_id                   VARCHAR(64) NOT NULL,
  order_status                  VARCHAR(32) NOT NULL,
  order_purchase_timestamp      DATETIME NOT NULL,
  order_approved_at             DATETIME NULL,
  order_delivered_carrier_date  DATETIME NULL,
  order_delivered_customer_date DATETIME NULL,
  order_estimated_delivery_date DATETIME NULL,
  PRIMARY KEY (order_id),
  INDEX idx_orders_customer (customer_id),
  INDEX idx_orders_status (order_status),
  INDEX idx_orders_purchase (order_purchase_timestamp),
  CONSTRAINT fk_orders_customer
    FOREIGN KEY (customer_id)
    REFERENCES customers (customer_id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 7. Order Items
CREATE TABLE order_items (
  order_id            VARCHAR(64) NOT NULL,
  order_item_id       INT NOT NULL,
  product_id          VARCHAR(64) NOT NULL,
  seller_id           VARCHAR(64) NOT NULL,
  shipping_limit_date DATETIME NULL,
  price               DECIMAL(10, 2) NOT NULL,
  freight_value       DECIMAL(10, 2) NOT NULL,
  PRIMARY KEY (order_id, order_item_id),
  INDEX idx_items_product (product_id),
  INDEX idx_items_seller (seller_id),
  CONSTRAINT fk_items_order
    FOREIGN KEY (order_id)
    REFERENCES orders (order_id)
    ON UPDATE CASCADE
    ON DELETE CASCADE,
  CONSTRAINT fk_items_product
    FOREIGN KEY (product_id)
    REFERENCES products (product_id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_items_seller
    FOREIGN KEY (seller_id)
    REFERENCES sellers (seller_id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 8. Order Payments
CREATE TABLE order_payments (
  order_id             VARCHAR(64) NOT NULL,
  payment_sequential   INT NOT NULL,
  payment_type         VARCHAR(32) NOT NULL,
  payment_installments INT NOT NULL,
  payment_value        DECIMAL(10, 2) NOT NULL,
  PRIMARY KEY (order_id, payment_sequential),
  INDEX idx_payment_type (payment_type),
  CONSTRAINT fk_payments_order
    FOREIGN KEY (order_id)
    REFERENCES orders (order_id)
    ON UPDATE CASCADE
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. Order Reviews
CREATE TABLE order_reviews (
  review_id               VARCHAR(64) NOT NULL,
  order_id                VARCHAR(64) NOT NULL,
  review_score            TINYINT NOT NULL,
  review_comment_title    VARCHAR(255) NULL,
  review_comment_message  TEXT NULL,
  review_creation_date    DATETIME NULL,
  review_answer_timestamp DATETIME NULL,
  PRIMARY KEY (review_id),
  INDEX idx_reviews_order (order_id),
  INDEX idx_reviews_score (review_score),
  CONSTRAINT chk_review_score CHECK (review_score BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_order
    FOREIGN KEY (order_id)
    REFERENCES orders (order_id)
    ON UPDATE CASCADE
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- Helpful DBMS Views for Storefront & BI Reporting
-- ============================================================================

CREATE VIEW vw_order_summary AS
SELECT
  o.order_id,
  o.order_status,
  o.order_purchase_timestamp,
  o.order_delivered_customer_date,
  o.order_estimated_delivery_date,
  c.customer_id,
  c.customer_name,
  c.customer_city,
  c.customer_state,
  COALESCE(SUM(oi.price), 0) AS items_subtotal,
  COALESCE(SUM(oi.freight_value), 0) AS freight_total,
  COALESCE(SUM(oi.price + oi.freight_value), 0) AS order_total,
  MAX(r.review_score) AS review_score
FROM orders o
JOIN customers c ON o.customer_id = c.customer_id
LEFT JOIN order_items oi ON o.order_id = oi.order_id
LEFT JOIN order_reviews r ON o.order_id = r.order_id
GROUP BY
  o.order_id, o.order_status, o.order_purchase_timestamp,
  o.order_delivered_customer_date, o.order_estimated_delivery_date,
  c.customer_id, c.customer_name, c.customer_city, c.customer_state;

CREATE VIEW vw_category_revenue AS
SELECT
  pct.product_category_name_english AS category_english,
  p.product_category_name AS category_portuguese,
  COUNT(oi.order_id) AS units_sold,
  ROUND(SUM(oi.price), 2) AS product_revenue,
  ROUND(SUM(oi.freight_value), 2) AS total_freight,
  ROUND(AVG(oi.price), 2) AS avg_item_price
FROM order_items oi
JOIN products p ON oi.product_id = p.product_id
JOIN product_category_translation pct ON p.product_category_name = pct.product_category_name
GROUP BY pct.product_category_name_english, p.product_category_name;

CREATE VIEW vw_seller_performance AS
SELECT
  s.seller_id,
  s.seller_name,
  s.seller_city,
  s.seller_state,
  COUNT(oi.order_id) AS units_sold,
  ROUND(SUM(oi.price + oi.freight_value), 2) AS total_gmv,
  ROUND(AVG(r.review_score), 2) AS avg_review_score
FROM sellers s
JOIN order_items oi ON s.seller_id = oi.seller_id
LEFT JOIN order_reviews r ON oi.order_id = r.order_id
GROUP BY s.seller_id, s.seller_name, s.seller_city, s.seller_state;
