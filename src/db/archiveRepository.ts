import { db } from './index.ts';
import {
  appRoles,
  appUserAccounts,
  archiveDocuments,
  companyProfiles,
  masterConfigs,
  masterLocations,
} from './schema.ts';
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
  MasterProvince,
  MasterPaymentStatus,
  RoleDefinition,
  UserAccount,
  UserLevel,
} from '../types.ts';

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

export interface LoadedDbArchiveState {
  hasData: boolean;
  state: Partial<AppState> | null;
  updatedAt: string | null;
}

export async function loadArchiveStateFromDb(): Promise<LoadedDbArchiveState> {
  try {
    const [
      profileRows,
      locationRows,
      documentRows,
      roleRows,
      userRows,
      configRows,
    ] = await Promise.all([
      db.select().from(companyProfiles),
      db.select().from(masterLocations),
      db.select().from(archiveDocuments),
      db.select().from(appRoles),
      db.select().from(appUserAccounts),
      db.select().from(masterConfigs),
    ]);

    const hasAnyData =
      profileRows.length > 0 ||
      locationRows.length > 0 ||
      documentRows.length > 0 ||
      roleRows.length > 0 ||
      userRows.length > 0 ||
      configRows.length > 0;

    if (!hasAnyData) {
      return { hasData: false, state: null, updatedAt: null };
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

    const locations: MasterArchiveLocation[] = locationRows.map((loc) => ({
      id: loc.id,
      namaLokasi: loc.namaLokasi,
      penanggungJawab: loc.penanggungJawab,
      lokasi: loc.lokasi,
    }));

    const roles: RoleDefinition[] = roleRows.map((r) => {
      const perms = (r.permissions || {}) as Partial<RolePermissionsJson>;
      return {
        id: r.id,
        roleName: r.roleName,
        level: r.level as UserLevel,
        deskripsi: r.deskripsi,
        canManageMaster: Boolean(perms.canManageMaster),
        canWriteDocs: Boolean(perms.canWriteDocs),
        canDeleteDocs: Boolean(perms.canDeleteDocs),
        canExportReport: Boolean(perms.canExportReport),
        canManageUsers: Boolean(perms.canManageUsers),
        canReceiveExpiryEmails: Boolean(perms.canReceiveExpiryEmails),
      };
    });

    const accounts: UserAccount[] = userRows.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      password: u.password,
      namaLengkap: u.namaLengkap,
      role: u.role,
      level: u.level as UserLevel,
      aktif: Boolean(u.aktif),
      lastLogin: u.lastLogin || '-',
    }));

    const provincesRow = configRows.find((c) => c.configKey === 'provinces');
    const statusesRow = configRows.find((c) => c.configKey === 'statuses');

    const companyRow =
      profileRows.find((p) => p.id === 'default') || profileRows[0];
    const companyProfile: CompanyProfile | undefined = companyRow
      ? {
          namaPerusahaan: companyRow.namaPerusahaan,
          logoDataUrl: companyRow.logoDataUrl,
          logoFileName: companyRow.logoFileName,
        }
      : undefined;

    const state: Partial<AppState> = {
      masterLocations: locations,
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
    if (accounts.length > 0) {
      state.users = accounts;
    }
    if (companyProfile) {
      state.companyProfile = companyProfile;
    }

    const latestTs =
      companyRow?.updatedAt?.toISOString() || new Date().toISOString();

    return {
      hasData: true,
      state,
      updatedAt: latestTs,
    };
  } catch (error) {
    console.error('Database loadArchiveStateFromDb failed:', error);
    throw new Error('Gagal memuat data arsip dari database.', { cause: error });
  }
}

export async function saveArchiveStateToDb(
  state: AppState,
  actorUid: string
): Promise<{ updatedAt: string }> {
  try {
    const now = new Date();

    await db.transaction(async (tx) => {
      // 1. Company profile (logo & nama perusahaan)
      if (state.companyProfile && state.companyProfile.namaPerusahaan) {
        await tx
          .insert(companyProfiles)
          .values({
            id: 'default',
            namaPerusahaan: state.companyProfile.namaPerusahaan,
            logoDataUrl: state.companyProfile.logoDataUrl || '',
            logoFileName: state.companyProfile.logoFileName || 'Logo.svg',
            updatedByUid: actorUid,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: companyProfiles.id,
            set: {
              namaPerusahaan: state.companyProfile.namaPerusahaan,
              logoDataUrl: state.companyProfile.logoDataUrl || '',
              logoFileName: state.companyProfile.logoFileName || 'Logo.svg',
              updatedByUid: actorUid,
              updatedAt: now,
            },
          });
      }

      // 2. Master Archive Locations
      await tx.delete(masterLocations);
      const locItems = Array.isArray(state.masterLocations)
        ? state.masterLocations
        : [];
      if (locItems.length > 0) {
        await tx.insert(masterLocations).values(
          locItems.map((loc) => ({
            id: String(loc.id),
            namaLokasi: String(loc.namaLokasi || ''),
            penanggungJawab: String(loc.penanggungJawab || ''),
            lokasi: String(loc.lokasi || ''),
            updatedByUid: actorUid,
            updatedAt: now,
          }))
        );
      }

      // 3. All 8 Archive Document Categories
      await tx.delete(archiveDocuments);
      const allDocRows: Array<{
        id: string;
        category: DocCategory;
        noArsip: string;
        locationId: string | null;
        payload: unknown;
        updatedByUid: string;
        updatedAt: Date;
      }> = [];

      const pushDocs = (
        category: DocCategory,
        docs: Array<{ id: string; noArsip?: string; arsipDokumenId?: string }> | undefined
      ) => {
        if (!Array.isArray(docs)) return;
        for (const doc of docs) {
          if (!doc || !doc.id) continue;
          allDocRows.push({
            id: `${category}:${String(doc.id)}`,
            category,
            noArsip: String(doc.noArsip || ''),
            locationId: doc.arsipDokumenId ? String(doc.arsipDokumenId) : null,
            payload: doc,
            updatedByUid: actorUid,
            updatedAt: now,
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

      if (allDocRows.length > 0) {
        // Insert in batches of 100 to keep parameter count safe
        const BATCH_SIZE = 100;
        for (let i = 0; i < allDocRows.length; i += BATCH_SIZE) {
          await tx
            .insert(archiveDocuments)
            .values(allDocRows.slice(i, i + BATCH_SIZE));
        }
      }

      // 4. Roles
      if (Array.isArray(state.roles) && state.roles.length > 0) {
        await tx.delete(appRoles);
        await tx.insert(appRoles).values(
          state.roles.map((r) => ({
            id: String(r.id),
            roleName: String(r.roleName || ''),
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
            updatedAt: now,
          }))
        );
      }

      // 5. User Accounts
      if (Array.isArray(state.users) && state.users.length > 0) {
        await tx.delete(appUserAccounts);
        await tx.insert(appUserAccounts).values(
          state.users.map((u) => ({
            id: String(u.id),
            username: String(u.username || ''),
            email: String(u.email || ''),
            password: String(u.password || ''),
            namaLengkap: String(u.namaLengkap || ''),
            role: String(u.role || 'Viewer'),
            level: String(u.level || 'Level 4 - Viewer'),
            aktif: u.aktif !== false,
            lastLogin: u.lastLogin || '-',
            firebaseUid: null,
            updatedAt: now,
          }))
        );
      }

      // 6. Master Reference Configs (Provinces & Payment Statuses)
      if (Array.isArray(state.masterProvinces)) {
        await tx
          .insert(masterConfigs)
          .values({
            configKey: 'provinces',
            data: state.masterProvinces,
            updatedByUid: actorUid,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: masterConfigs.configKey,
            set: {
              data: state.masterProvinces,
              updatedByUid: actorUid,
              updatedAt: now,
            },
          });
      }

      if (Array.isArray(state.masterStatuses)) {
        await tx
          .insert(masterConfigs)
          .values({
            configKey: 'statuses',
            data: state.masterStatuses,
            updatedByUid: actorUid,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: masterConfigs.configKey,
            set: {
              data: state.masterStatuses,
              updatedByUid: actorUid,
              updatedAt: now,
            },
          });
      }
    });

    return { updatedAt: now.toISOString() };
  } catch (error) {
    console.error('Database saveArchiveStateToDb failed:', error);
    throw new Error('Gagal menyimpan data arsip ke database.', { cause: error });
  }
}
