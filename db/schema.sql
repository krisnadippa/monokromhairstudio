-- Monokrom Hair Studio — Neon PostgreSQL Schema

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
  capster_name VARCHAR(120) NOT NULL,
  items JSONB NOT NULL,
  total_amount INTEGER NOT NULL,
  discount_amount INTEGER DEFAULT 0,
  promo_code VARCHAR(40),
  payment_method VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Lunas',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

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
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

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
