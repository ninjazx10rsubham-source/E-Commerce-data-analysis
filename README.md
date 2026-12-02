# Mercado Brasil — Olist Brazilian E-Commerce Platform (FSD + DBMS + Data Analysis)

A **100% local** integrated **Full Stack Development (FSD)**, **Database Management System (DBMS)**, and **Data Analysis** project built strictly with **HTML, CSS, Tailwind CSS, and Vanilla JavaScript** — using the **Olist Brazilian E-Commerce dataset schema** stored locally in **IndexedDB** (no Supabase, no external backend).

## Project Structure

```text
brazilian-ecommerce-platform/
├── index.html                        # Application shell (Tailwind CSS + 3-pillar layout)
├── css/
│   └── styles.css                    # Custom design tokens, ER diagram, SQL editor & print styles
└── js/
    ├── app.js                        # App bootstrapper & reactive state coordinator
    ├── data/
    │   └── olist-seed.js             # Deterministic 9-table Olist Brazilian E-Commerce dataset
    ├── db/
    │   ├── indexeddb-store.js        # Local relational DB engine (IndexedDB + PK/FK integrity)
    │   ├── csv-parser.js             # Pure JS RFC-4180 CSV parser & Kaggle auto-mapper
    │   └── sql-engine.js             # Pure JS SQL parser/executor (JOIN, GROUP BY, CRUD)
    ├── analytics/
    │   ├── analytics-engine.js       # Real-time KPI, SLA correlation, geo & RFM computation
    │   └── charts.js                 # Pure JS interactive SVG chart renderers + tooltips
    └── ui/
        ├── storefront.js             # FSD Storefront, Cart, Checkout, Orders & Seller CRUD
        ├── dbms-studio.js            # ER Diagram, Table Browser, SQL Console & CSV Importer
        └── analytics-dashboard.js    # BI Dashboard, filters & CSV/Print report export
```

## 3 Integrated Academic Pillars

### 1. Full Stack Development (FSD) — Storefront
- **Catalog & Discovery**: Search, filter by translated Olist categories and Brazilian states (`SP`, `RJ`, `MG`, `RS`, `PR`, etc.), and sort by popularity, rating, or price (`R$`).
- **Shopping Cart & Relational Checkout**: Persistent cart (`localStorage`), dynamic interstate freight calculation (`freight_value`), existing or new customer registration, and Olist payment methods (`credit_card` with 1x–12x installments, `boleto`, `voucher`, `debit_card`). Checkout commits atomically across `customers`, `orders`, `order_items`, `order_payments`, and `products`.
- **Orders & Reviews**: Track orders, advance fulfillment statuses (`approved` → `shipped` → `delivered`), and submit `1–5` star customer reviews into `order_reviews`.
- **Seller Portal**: Full product `INSERT` and `DELETE` CRUD with category Foreign Key checks.

### 2. Database Management System (DBMS) — Local Relational Engine
- **9 Normalized Olist Tables**: `customers`, `sellers`, `product_category_translation`, `products`, `orders`, `order_items`, `order_payments`, `order_reviews`, and `geolocation`.
- **Interactive ER Schema Diagram**: Inspect Primary Keys (`PK`), Foreign Keys (`FK`), data types, and relationships.
- **Table Browser & CRUD**: Paginated table viewer with PK uniqueness and FK referential integrity enforcement.
- **Pure JS SQL Console**: Supports `CREATE TABLE`, `DROP TABLE`, `SELECT`, `INNER/LEFT JOIN`, `WHERE` (`=`, `!=`, `>`, `<`, `LIKE`, `IN`, `AND`, `OR`), `GROUP BY`, `COUNT/SUM/AVG/MIN/MAX`, `ORDER BY`, `LIMIT`, `INSERT INTO`, `UPDATE`, `DELETE FROM`, `SHOW TABLES`, and `DESCRIBE`.
- **MySQL Workbench / XAMPP phpMyAdmin Scripts (`sql/`)**:
  - `sql/01_schema.sql` — `CREATE DATABASE`, all 9 normalized `CREATE TABLE` statements with `PRIMARY KEY`, `FOREIGN KEY`, `CHECK`, indexes, and 3 BI views (`vw_order_summary`, `vw_category_revenue`, `vw_seller_performance`).
  - `sql/02_seed_data.sql` — All 1,103 relational `INSERT INTO` rows matching the web storefront.
  - `sql/03_analysis_queries.sql` — Analytical SQL queries (monthly GMV, category revenue, state SLA %, delivery-vs-rating correlation, payment installments, and RFM CTE).
- **Kaggle Olist CSV Importer**: Import official Kaggle Olist CSV files locally with automatic table detection.

### 3. Data Analysis — BI & Visualizations
- **Executive KPIs**: GMV (`R$`), Product Revenue, Freight Ratio, Total Orders, AOV, On-Time Delivery SLA (`%`), Avg Delivery Days, and Avg Review Score.
- **Interactive Pure SVG Charts**:
  1. Monthly GMV & Order Volume Trend
  2. Top Product Categories by Revenue
  3. Brazil Geographic Demand Bubble Map (plotted from `geolocation_lat` / `geolocation_lng`)
  4. Payment Methods Donut & Installment Split
  5. Delivery Delay vs. Customer Review Score Correlation
- **RFM Customer Segmentation & Seller Leaderboard**: Live Recency/Frequency/Monetary cohorts and top seller rankings, plus CSV & Print report export.

## Running Locally

1. **Direct Open**: Double-click `index.html` in your browser, OR
2. **Local Static Server**:
   ```bash
   cd brazilian-ecommerce-platform
   python -m http.server 8080
   ```
   Then open `http://localhost:8080`.
