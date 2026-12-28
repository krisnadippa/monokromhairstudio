-- Monokrom Hair Studio — Complete PostgreSQL Schema (Neon & Local PostgreSQL)

CREATE TABLE IF NOT EXISTS capsters (
  id VARCHAR(20) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  branch_name VARCHAR(120) NOT NULL,
  role VARCHAR(80) NOT NULL,
  username VARCHAR(60) UNIQUE NOT NULL,
  password TEXT NOT NULL,
  nik_ktp VARCHAR(16),
  address TEXT,
  phone VARCHAR(30),
  base_monthly_pay INTEGER NOT NULL DEFAULT 1300000,
  service_commission_rate INTEGER NOT NULL DEFAULT 40,
  service_commission_type VARCHAR(10) NOT NULL DEFAULT 'percent',
  product_commission_rate INTEGER NOT NULL DEFAULT 10,
  product_commission_type VARCHAR(10) NOT NULL DEFAULT 'percent',
  treatment_commissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  photo_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS promo_codes (
  id VARCHAR(30) PRIMARY KEY,
  code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(180) NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('percentage', 'fixed')),
  discount_value INTEGER NOT NULL,
  min_order INTEGER NOT NULL DEFAULT 0,
  max_discount INTEGER,
  branch_id VARCHAR(20) NOT NULL DEFAULT 'all',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  used_count INTEGER NOT NULL DEFAULT 0,
  valid_until VARCHAR(40) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(30) PRIMARY KEY,
  customer_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  branch_name VARCHAR(120) NOT NULL,
  service_name VARCHAR(150) NOT NULL,
  capster_name VARCHAR(120) NOT NULL,
  booking_date VARCHAR(50) NOT NULL,
  booking_time VARCHAR(30) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id VARCHAR(30) PRIMARY KEY,
  invoice_no VARCHAR(40) UNIQUE NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  branch_name VARCHAR(120) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  capster_id VARCHAR(20),
  capster_name VARCHAR(120) NOT NULL,
  capster_commission INTEGER,
  commission_snapshot JSONB,
  items JSONB NOT NULL,
  total_amount INTEGER NOT NULL,
  discount_amount INTEGER DEFAULT 0,
  promo_code VARCHAR(40),
  payment_method VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Lunas',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS capster_id VARCHAR(20),
  ADD COLUMN IF NOT EXISTS capster_commission INTEGER,
  ADD COLUMN IF NOT EXISTS commission_snapshot JSONB;

CREATE TABLE IF NOT EXISTS attendance (
  id VARCHAR(30) PRIMARY KEY,
  capster_id VARCHAR(20) NOT NULL,
  capster_name VARCHAR(120) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  role VARCHAR(80) NOT NULL,
  clock_in VARCHAR(30) NOT NULL,
  clock_out VARCHAR(30) DEFAULT 'Belum',
  status VARCHAR(30) NOT NULL,
  date VARCHAR(50) NOT NULL,
  photo_url TEXT,
  late_minutes INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kasbon (
  id VARCHAR(30) PRIMARY KEY,
  capster_name VARCHAR(120) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  nominal INTEGER NOT NULL,
  reason TEXT NOT NULL,
  date VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Menunggu',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory (
  id VARCHAR(30) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  category VARCHAR(80) NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 5,
  unit VARCHAR(30) NOT NULL,
  price INTEGER NOT NULL,
  cost_price INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE inventory
  ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS capster_reviews (
  id VARCHAR(30) PRIMARY KEY,
  capster_id VARCHAR(20) NOT NULL,
  capster_name VARCHAR(120) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  rating NUMERIC(2,1) NOT NULL,
  date VARCHAR(40) NOT NULL,
  service_name VARCHAR(150) NOT NULL,
  comment TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) UNIQUE NOT NULL,
  branch_id VARCHAR(20) NOT NULL DEFAULT 'cabang1',
  stamps_count INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  last_visit_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS packages (
  id VARCHAR(30) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  duration VARCHAR(40) NOT NULL,
  price INTEGER NOT NULL,
  branch_id VARCHAR(20) NOT NULL DEFAULT 'all',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE packages
  ADD COLUMN IF NOT EXISTS branch_id VARCHAR(20) NOT NULL DEFAULT 'all';

CREATE TABLE IF NOT EXISTS studio_settings (
  id VARCHAR(30) PRIMARY KEY,
  attendance_start_time VARCHAR(10) NOT NULL DEFAULT '10:00',
  attendance_end_time VARCHAR(10) NOT NULL DEFAULT '21:00',
  loyalty_target_cuts INTEGER NOT NULL DEFAULT 6,
  max_kasbon_amount INTEGER NOT NULL DEFAULT 500000,
  whatsapp_cabang1 VARCHAR(30) NOT NULL DEFAULT '',
  whatsapp_cabang2 VARCHAR(30) NOT NULL DEFAULT '',
  monthly_leave_limit INTEGER NOT NULL DEFAULT 4,
  absence_penalty_per_day INTEGER NOT NULL DEFAULT 50000,
  accumulate_leave_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  late_penalty_percent INTEGER NOT NULL DEFAULT 25,
  diagnostics_heartbeat_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  closed_dates TEXT NOT NULL DEFAULT '[]',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

INSERT INTO studio_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS expenses (
  id VARCHAR(40) PRIMARY KEY,
  branch_id VARCHAR(20) NOT NULL,
  branch_name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  amount INTEGER NOT NULL,
  expense_date VARCHAR(20) NOT NULL,
  created_by VARCHAR(60),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payroll_payments (
  id VARCHAR(40) PRIMARY KEY,
  capster_id VARCHAR(20) NOT NULL,
  capster_name VARCHAR(120) NOT NULL,
  branch_id VARCHAR(20) NOT NULL,
  period_ym VARCHAR(10) NOT NULL,
  base_pay_net INTEGER NOT NULL DEFAULT 0,
  commission_total INTEGER NOT NULL DEFAULT 0,
  total_paid INTEGER NOT NULL DEFAULT 0,
  paid_by VARCHAR(60),
  paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (capster_id, period_ym)
);

CREATE TABLE IF NOT EXISTS diagnostics_logs (
  id VARCHAR(40) PRIMARY KEY,
  dedup_key VARCHAR(64) UNIQUE NOT NULL,
  error_code VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  stack_trace TEXT,
  user_id VARCHAR(60),
  role VARCHAR(30),
  branch_id VARCHAR(20),
  route VARCHAR(120),
  endpoint VARCHAR(120),
  http_status INTEGER,
  duration_ms INTEGER,
  browser VARCHAR(60),
  os VARCHAR(60),
  app_version VARCHAR(30),
  network_status VARCHAR(20),
  correlation_id VARCHAR(60),
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS diagnostics_heartbeats (
  session_key VARCHAR(100) PRIMARY KEY,
  user_id VARCHAR(60),
  role VARCHAR(30),
  branch_id VARCHAR(20),
  active_tab VARCHAR(40),
  browser VARCHAR(60),
  os VARCHAR(60),
  network_status VARCHAR(20),
  visibility_state VARCHAR(20),
  status VARCHAR(20),
  last_ping_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
