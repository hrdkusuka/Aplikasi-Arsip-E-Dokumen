import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  AppState,
  CompanyProfile,
  DocENOP,
  DocESPPT,
  DocIMB,
  DocK3,
  DocMerk,
  DocSLO,
  DocTanah,
  DocUjiTimbangan,
  MasterArchiveLocation,
  MasterPaymentStatus,
  MasterProvince,
  RoleDefinition,
  UserAccount,
  UserLevel,
} from '../types';

type DocCategory =
  | 'ENOP'
  | 'ESPPT'
  | 'MERK'
  | 'K3'
  | 'TANAH'
  | 'IMB'
  | 'SLO'
  | 'TIMBANGAN';

interface RolePermissionsJson {
  canManageMaster: boolean;
  canWriteDocs: boolean;
  canDeleteDocs: boolean;
  canExportReport: boolean;
  canManageUsers: boolean;
  canReceiveExpiryEmails?: boolean;
}

export interface SupabaseLoadResult {
  success: boolean;
  hasData?: boolean;
  state?: Partial<AppState> | null;
  updatedAt?: string | null;
  error?: string;
}

export interface SupabaseSaveResult {
  success: boolean;
  updatedAt?: string;
  error?: string;
}

let cachedClient: SupabaseClient | null = null;

function cleanEnvValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^["']+|["']+$/g, '').trim();
}

function getSupabaseEnv(): { url: string; anonKey: string } {
  const env = import.meta.env as Record<string, unknown>;
  let url = cleanEnvValue(env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '');
  const anonKey = cleanEnvValue(
    env.VITE_SUPABASE_ANON_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      ''
  );
  if (url && !/^https?:\/\//i.test(url) && url.includes('.supabase.co')) {
    url = `https://${url}`;
  }
  url = url.replace(/\/+$/, '');
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    const { url, anonKey } = getSupabaseEnv();
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}

export async function loadCompanyProfileFromSupabase(): Promise<CompanyProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('company_profiles')
      .select('id, nama_perusahaan, logo_data_url, logo_file_name')
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) return null;
    return {
      namaPerusahaan: String(data.nama_perusahaan || ''),
      logoDataUrl: String(data.logo_data_url || ''),
      logoFileName: String(data.logo_file_name || 'Logo.svg'),
    };
  } catch {
    return null;
  }
}

export async function loadAppStateFromSupabase(): Promise<SupabaseLoadResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase belum dikonfigurasi.' };
  }

  try {
    const [
      profileRes,
      locationsRes,
      documentsRes,
      rolesRes,
      usersRes,
      configsRes,
    ] = await Promise.all([
      client.from('company_profiles').select('*'),
      client.from('master_locations').select('*'),
      client.from('archive_documents').select('*'),
      client.from('app_roles').select('*'),
      client.from('app_user_accounts').select('*'),
      client.from('master_configs').select('*'),
    ]);

    const firstError =
      profileRes.error ||
      locationsRes.error ||
      documentsRes.error ||
      rolesRes.error ||
      usersRes.error ||
      configsRes.error;

    if (firstError) {
      console.error('Supabase load error:', firstError);
      return {
        success: false,
        error: 'Gagal memuat data dari Supabase.',
      };
    }

    const profileRows = profileRes.data || [];
    const locationRows = locationsRes.data || [];
    const documentRows = documentsRes.data || [];
    const roleRows = rolesRes.data || [];
    const userRows = usersRes.data || [];
    const configRows = configsRes.data || [];

    const hasAnyData =
      profileRows.length > 0 ||
      locationRows.length > 0 ||
      documentRows.length > 0 ||
      roleRows.length > 0 ||
      userRows.length > 0 ||
      configRows.length > 0;

    if (!hasAnyData) {
      return { success: true, hasData: false, state: null, updatedAt: null };
    }

    const docsENOP: DocENOP[] = [];
    const docsESPPT: DocESPPT[] = [];
    const docsMerk: DocMerk[] = [];
    const docsK3: DocK3[] = [];
    const docsTanah: DocTanah[] = [];
    const docsIMB: DocIMB[] = [];
    const docsSLO: DocSLO[] = [];
    const docsTimbangan: DocUjiTimbangan[] = [];

    for (const row of documentRows) {
      const payload = row.payload as Record<string, unknown>;
      switch (row.category as DocCategory) {
        case 'ENOP':
          docsENOP.push(payload as unknown as DocENOP);
          break;
        case 'ESPPT':
          docsESPPT.push(payload as unknown as DocESPPT);
          break;
        case 'MERK':
          docsMerk.push(payload as unknown as DocMerk);
          break;
        case 'K3':
          docsK3.push(payload as unknown as DocK3);
          break;
        case 'TANAH':
          docsTanah.push(payload as unknown as DocTanah);
          break;
        case 'IMB':
          docsIMB.push(payload as unknown as DocIMB);
          break;
        case 'SLO':
          docsSLO.push(payload as unknown as DocSLO);
          break;
        case 'TIMBANGAN':
          docsTimbangan.push(payload as unknown as DocUjiTimbangan);
          break;
      }
    }

    const masterLocations: MasterArchiveLocation[] = locationRows.map((loc) => ({
      id: String(loc.id),
      namaLokasi: String(loc.nama_lokasi || ''),
      penanggungJawab: String(loc.penanggung_jawab || ''),
      lokasi: String(loc.lokasi || ''),
    }));

    const roles: RoleDefinition[] = roleRows.map((r) => {
      const perms = (r.permissions || {}) as Partial<RolePermissionsJson>;
      return {
        id: String(r.id),
        roleName: String(r.role_name || ''),
        level: String(r.level || 'Level 4 - Viewer') as UserLevel,
        deskripsi: String(r.deskripsi || ''),
        canManageMaster: Boolean(perms.canManageMaster),
        canWriteDocs: Boolean(perms.canWriteDocs),
        canDeleteDocs: Boolean(perms.canDeleteDocs),
        canExportReport: Boolean(perms.canExportReport),
        canManageUsers: Boolean(perms.canManageUsers),
        canReceiveExpiryEmails: Boolean(perms.canReceiveExpiryEmails),
      };
    });

    const users: UserAccount[] = userRows.map((u) => ({
      id: String(u.id),
      username: String(u.username || ''),
      email: String(u.email || ''),
      password: String(u.password || ''),
      namaLengkap: String(u.nama_lengkap || ''),
      role: String(u.role || 'Viewer'),
      level: String(u.level || 'Level 4 - Viewer') as UserLevel,
      aktif: u.aktif !== false,
      lastLogin: String(u.last_login || '-'),
    }));

    const provincesRow = configRows.find((c) => c.config_key === 'provinces');
    const statusesRow = configRows.find((c) => c.config_key === 'statuses');

    const companyRow =
      profileRows.find((p) => p.id === 'default') || profileRows[0];

    const state: Partial<AppState> = {
      masterLocations,
      docsENOP,
      docsESPPT,
      docsMerk,
      docsK3,
      docsTanah,
      docsIMB,
      docsSLO,
      docsTimbangan,
    };

    if (provincesRow && Array.isArray(provincesRow.data)) {
      state.masterProvinces = provincesRow.data as MasterProvince[];
    }
    if (statusesRow && Array.isArray(statusesRow.data)) {
      state.masterStatuses = statusesRow.data as MasterPaymentStatus[];
    }
    if (roles.length > 0) {
      state.roles = roles;
    }
    if (users.length > 0) {
      state.users = users;
    }
    if (companyRow && companyRow.nama_perusahaan) {
      state.companyProfile = {
        namaPerusahaan: String(companyRow.nama_perusahaan),
        logoDataUrl: String(companyRow.logo_data_url || ''),
        logoFileName: String(companyRow.logo_file_name || 'Logo.svg'),
      };
    }

    return {
      success: true,
      hasData: true,
      state,
      updatedAt: companyRow?.updated_at
        ? String(companyRow.updated_at)
        : new Date().toISOString(),
    };
  } catch (error) {
    console.error('loadAppStateFromSupabase failed:', error);
    return {
      success: false,
      error: 'Gagal terhubung ke Supabase.',
    };
  }
}

async function syncTableRows(
  client: SupabaseClient,
  table: string,
  rows: Array<Record<string, unknown> & { id: string }>
): Promise<string | null> {
  // 1. Upsert current rows in safe batches of 100
  if (rows.length > 0) {
    const BATCH = 100;
    for (let i = 0; i < rows.length; i += BATCH) {
      const { error } = await client
        .from(table)
        .upsert(rows.slice(i, i + BATCH), { onConflict: 'id' });
      if (error) return error.message;
    }
  }

  // 2. Remove stale rows that were deleted in the UI
  const { data: existingRows, error: fetchErr } = await client
    .from(table)
    .select('id');
  if (fetchErr) return fetchErr.message;

  const keepIds = new Set(rows.map((r) => r.id));
  const idsToDelete = (existingRows || [])
    .map((r) => String(r.id))
    .filter((id) => !keepIds.has(id));

  if (idsToDelete.length > 0) {
    const BATCH = 100;
    for (let i = 0; i < idsToDelete.length; i += BATCH) {
      const { error: delErr } = await client
        .from(table)
        .delete()
        .in('id', idsToDelete.slice(i, i + BATCH));
      if (delErr) return delErr.message;
    }
  }

  return null;
}

export async function saveAppStateToSupabase(
  state: AppState
): Promise<SupabaseSaveResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase belum dikonfigurasi.' };
  }

  try {
    const nowIso = new Date().toISOString();

    // 1. Company profile (logo & company name)
    if (state.companyProfile && state.companyProfile.namaPerusahaan) {
      const { error } = await client.from('company_profiles').upsert(
        {
          id: 'default',
          nama_perusahaan: state.companyProfile.namaPerusahaan,
          logo_data_url: state.companyProfile.logoDataUrl || '',
          logo_file_name: state.companyProfile.logoFileName || 'Logo.svg',
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
      if (error) {
        return { success: false, error: error.message };
      }
    }

    // 2. Master locations
    const locRows = (state.masterLocations || []).map((loc) => ({
      id: String(loc.id),
      nama_lokasi: String(loc.namaLokasi || ''),
      penanggung_jawab: String(loc.penanggungJawab || ''),
      lokasi: String(loc.lokasi || ''),
      updated_at: nowIso,
    }));
    const locErr = await syncTableRows(client, 'master_locations', locRows);
    if (locErr) return { success: false, error: locErr };

    // 3. All 8 document categories
    const docRows: Array<Record<string, unknown> & { id: string }> = [];
    const pushDocs = (
      category: DocCategory,
      docs: Array<{ id: string; noArsip?: string; arsipDokumenId?: string }> | undefined
    ) => {
      if (!Array.isArray(docs)) return;
      for (const doc of docs) {
        if (!doc || !doc.id) continue;
        docRows.push({
          id: `${category}:${String(doc.id)}`,
          category,
          no_arsip: String(doc.noArsip || ''),
          location_id: doc.arsipDokumenId ? String(doc.arsipDokumenId) : null,
          payload: doc,
          updated_at: nowIso,
        });
      }
    };

    pushDocs('ENOP', state.docsENOP);
    pushDocs('ESPPT', state.docsESPPT);
    pushDocs('MERK', state.docsMerk);
    pushDocs('K3', state.docsK3);
    pushDocs('TANAH', state.docsTanah);
    pushDocs('IMB', state.docsIMB);
    pushDocs('SLO', state.docsSLO);
    pushDocs('TIMBANGAN', state.docsTimbangan);

    const docErr = await syncTableRows(client, 'archive_documents', docRows);
    if (docErr) return { success: false, error: docErr };

    // 4. Roles
    if (Array.isArray(state.roles) && state.roles.length > 0) {
      const roleRows = state.roles.map((r) => ({
        id: String(r.id),
        role_name: String(r.roleName || ''),
        level: String(r.level || 'Level 4 - Viewer'),
        deskripsi: String(r.deskripsi || ''),
        permissions: {
          canManageMaster: Boolean(r.canManageMaster),
          canWriteDocs: Boolean(r.canWriteDocs),
          canDeleteDocs: Boolean(r.canDeleteDocs),
          canExportReport: Boolean(r.canExportReport),
          canManageUsers: Boolean(r.canManageUsers),
          canReceiveExpiryEmails: Boolean(r.canReceiveExpiryEmails),
        },
        updated_at: nowIso,
      }));
      const roleErr = await syncTableRows(client, 'app_roles', roleRows);
      if (roleErr) return { success: false, error: roleErr };
    }

    // 5. User Accounts
    if (Array.isArray(state.users) && state.users.length > 0) {
      const userRows = state.users.map((u) => ({
        id: String(u.id),
        username: String(u.username || ''),
        email: String(u.email || ''),
        password: String(u.password || ''),
        nama_lengkap: String(u.namaLengkap || ''),
        role: String(u.role || 'Viewer'),
        level: String(u.level || 'Level 4 - Viewer'),
        aktif: u.aktif !== false,
        last_login: u.lastLogin || '-',
        updated_at: nowIso,
      }));
      const userErr = await syncTableRows(client, 'app_user_accounts', userRows);
      if (userErr) return { success: false, error: userErr };
    }

    // 6. Master Configs (Provinces & Payment Statuses)
    const configPayload: Array<{
      config_key: string;
      data: unknown;
      updated_at: string;
    }> = [];
    if (Array.isArray(state.masterProvinces)) {
      configPayload.push({
        config_key: 'provinces',
        data: state.masterProvinces,
        updated_at: nowIso,
      });
    }
    if (Array.isArray(state.masterStatuses)) {
      configPayload.push({
        config_key: 'statuses',
        data: state.masterStatuses,
        updated_at: nowIso,
      });
    }
    if (configPayload.length > 0) {
      const { error: cfgErr } = await client
        .from('master_configs')
        .upsert(configPayload, { onConflict: 'config_key' });
      if (cfgErr) return { success: false, error: cfgErr.message };
    }

    return { success: true, updatedAt: nowIso };
  } catch (error) {
    console.error('saveAppStateToSupabase failed:', error);
    return {
      success: false,
      error: 'Gagal menyimpan data ke Supabase.',
    };
  }
}
