import { relations } from 'drizzle-orm';
import {
  boolean,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Authenticated Firebase users table
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Company profile & logo (shared across all devices: Laptop & HP)
export const companyProfiles = pgTable('company_profiles', {
  id: text('id').primaryKey(),
  namaPerusahaan: text('nama_perusahaan').notNull(),
  logoDataUrl: text('logo_data_url').notNull(),
  logoFileName: text('logo_file_name').notNull(),
  updatedByUid: text('updated_by_uid').references(() => users.uid),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Master physical archive locations
export const masterLocations = pgTable('master_locations', {
  id: text('id').primaryKey(),
  namaLokasi: text('nama_lokasi').notNull(),
  penanggungJawab: text('penanggung_jawab').notNull(),
  lokasi: text('lokasi').notNull(),
  updatedByUid: text('updated_by_uid').references(() => users.uid),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Unified archive documents table across all 8 categories
// Categories: ENOP | ESPPT | MERK | K3 | TANAH | IMB | SLO | TIMBANGAN
export const archiveDocuments = pgTable('archive_documents', {
  id: text('id').primaryKey(),
  category: text('category').notNull(),
  noArsip: text('no_arsip').notNull(),
  locationId: text('location_id'),
  payload: jsonb('payload').notNull(),
  updatedByUid: text('updated_by_uid').references(() => users.uid),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// RBAC Role definitions
export const appRoles = pgTable('app_roles', {
  id: text('id').primaryKey(),
  roleName: text('role_name').notNull(),
  level: text('level').notNull(),
  deskripsi: text('deskripsi').notNull(),
  permissions: jsonb('permissions').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Application user accounts & role assignments (for RBAC & Excel/PDF export)
export const appUserAccounts = pgTable('app_user_accounts', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  email: text('email').notNull(),
  password: text('password').notNull(),
  namaLengkap: text('nama_lengkap').notNull(),
  role: text('role').notNull(),
  level: text('level').notNull(),
  aktif: boolean('aktif').notNull().default(true),
  lastLogin: text('last_login'),
  firebaseUid: text('firebase_uid').references(() => users.uid),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Master reference configs (provinces, payment statuses, etc.)
export const masterConfigs = pgTable('master_configs', {
  configKey: text('config_key').primaryKey(),
  data: jsonb('data').notNull(),
  updatedByUid: text('updated_by_uid').references(() => users.uid),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  companyProfiles: many(companyProfiles),
  archiveDocuments: many(archiveDocuments),
  userAccounts: many(appUserAccounts),
}));

export const companyProfilesRelations = relations(companyProfiles, ({ one }) => ({
  updatedBy: one(users, {
    fields: [companyProfiles.updatedByUid],
    references: [users.uid],
  }),
}));

export const archiveDocumentsRelations = relations(archiveDocuments, ({ one }) => ({
  updatedBy: one(users, {
    fields: [archiveDocuments.updatedByUid],
    references: [users.uid],
  }),
}));

export const appUserAccountsRelations = relations(appUserAccounts, ({ one }) => ({
  firebaseUser: one(users, {
    fields: [appUserAccounts.firebaseUid],
    references: [users.uid],
  }),
}));
