-- ============================================================================
-- SKEMA DATABASE SUPABASE (POSTGRESQL) — SISTEM ARSIP DOKUMEN TERPADU
-- ============================================================================
-- Cara Menjalankan:
-- 1. Buka dashboard proyek Anda di https://supabase.com
-- 2. Pilih menu "SQL Editor" -> klik "New query"
-- 3. Tempel seluruh isi skrip ini lalu klik "Run"
-- 4. Ambil Project URL & Anon Public Key dari Project Settings -> API
-- 5. Masukkan ke Environment Variables di Vercel / file .env:
--      VITE_SUPABASE_URL="https://xxxx.supabase.co"
--      VITE_SUPABASE_ANON_KEY="eyJhbGciOi..."
-- ============================================================================

-- 1. Profil Perusahaan & Logo (otomatis tampil di Laptop & HP)
CREATE TABLE IF NOT EXISTS public.company_profiles (
  id TEXT PRIMARY KEY,
  nama_perusahaan TEXT NOT NULL,
  logo_data_url TEXT NOT NULL DEFAULT '',
  logo_file_name TEXT NOT NULL DEFAULT 'Logo.svg',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Data Master: Lokasi Penyimpanan Arsip Fisik
CREATE TABLE IF NOT EXISTS public.master_locations (
  id TEXT PRIMARY KEY,
  nama_lokasi TEXT NOT NULL,
  penanggung_jawab TEXT NOT NULL DEFAULT '',
  lokasi TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Arsip Dokumen (Seluruh 8 Kategori: ENOP, ESPPT, MERK, K3, TANAH, IMB, SLO, TIMBANGAN)
CREATE TABLE IF NOT EXISTS public.archive_documents (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  no_arsip TEXT NOT NULL DEFAULT '',
  location_id TEXT,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_archive_documents_category
  ON public.archive_documents (category);

CREATE INDEX IF NOT EXISTS idx_archive_documents_no_arsip
  ON public.archive_documents (no_arsip);

-- 4. Master Roles & Hak Akses RBAC
CREATE TABLE IF NOT EXISTS public.app_roles (
  id TEXT PRIMARY KEY,
  role_name TEXT NOT NULL,
  level TEXT NOT NULL,
  deskripsi TEXT NOT NULL DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Daftar Akun Pengguna (Users & Roles)
CREATE TABLE IF NOT EXISTS public.app_user_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  password TEXT NOT NULL DEFAULT '',
  nama_lengkap TEXT NOT NULL,
  role TEXT NOT NULL,
  level TEXT NOT NULL,
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  last_login TEXT DEFAULT '-',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_user_accounts_username
  ON public.app_user_accounts (username);

-- 6. Referensi Master (Provinsi/Kota Indonesia & Status Bayar)
CREATE TABLE IF NOT EXISTS public.master_configs (
  config_key TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.company_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_configs ENABLE ROW LEVEL SECURITY;

-- Kebijakan akses aplikasi untuk proyek internal (anon & authenticated key).
-- Jika kelak Anda mengaktifkan Supabase Auth bawaan, Anda dapat memperketat
-- kebijakan ini menjadi TO authenticated.
GRANT USAGE ON SCHEMA public TO anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'company_profiles',
    'master_locations',
    'archive_documents',
    'app_roles',
    'app_user_accounts',
    'master_configs'
  ]
  LOOP
    EXECUTE format('GRANT ALL ON TABLE public.%I TO anon, authenticated;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "allow_app_access_%s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "allow_app_access_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
      tbl,
      tbl
    );
  END LOOP;
END $$;
