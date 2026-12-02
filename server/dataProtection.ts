import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BackupVerificationResult,
  DataProtectionAuditReport,
  DataProtectionCheckItem,
} from '../src/types.ts';
import {
  appendIntegrationLog,
  createDatabaseBackup,
  listDatabaseBackups,
} from './integrations.ts';
import {
  BACKUPS_DIR,
  DB_FILE_PATH,
  DELIVERABLES_DIR,
  FEED_MEDIA_DIR,
  getDb,
  saveDb,
  type ServerDatabase,
  type StoredUser,
} from './store.ts';

function resolveSafeBackupPath(fileName: string): string | null {
  const clean = String(fileName || '').trim();
  if (!clean || !/^[a-zA-Z0-9._-]+\.json$/.test(clean)) {
    return null;
  }
  const base = path.resolve(BACKUPS_DIR);
  const resolved = path.resolve(base, clean);
  if (!resolved.startsWith(base + path.sep)) {
    return null;
  }
  return resolved;
}

function collectLocalMediaReferences(db: Partial<ServerDatabase>): string[] {
  const refs = new Set<string>();
  const addIfMedia = (val: unknown) => {
    if (typeof val === 'string' && val.startsWith('/api/feed/media/')) {
      refs.add(val.slice('/api/feed/media/'.length));
    }
  };

  addIfMedia(db.ownerProfile?.avatarUrl);
  addIfMedia(db.ownerProfile?.coverUrl);

  for (const u of db.users || []) {
    addIfMedia(u.avatarUrl);
    addIfMedia(u.coverUrl);
  }
  for (const v of db.vendors || []) {
    addIfMedia(v.avatarUrl);
    addIfMedia(v.coverUrl);
  }
  for (const p of db.products || []) {
    addIfMedia(p.coverUrl);
  }
  for (const post of db.feedPosts || []) {
    addIfMedia(post.mediaUrl);
    addIfMedia(post.coverUrl);
  }
  for (const rep of db.userReports || []) {
    for (const att of rep.evidenceAttachments || []) {
      addIfMedia(att.dataUrl);
    }
  }

  return Array.from(refs);
}

function countMissingMediaFiles(db: Partial<ServerDatabase>): number {
  const mediaFiles = collectLocalMediaReferences(db);
  let missing = 0;
  for (const fileName of mediaFiles) {
    if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) continue;
    const full = path.join(FEED_MEDIA_DIR, fileName);
    if (!fs.existsSync(full)) {
      missing += 1;
    }
  }
  const digitalFiles = db.digitalFiles || {};
  for (const meta of Object.values(digitalFiles)) {
    if (!meta?.storedFileName) continue;
    const full = path.join(DELIVERABLES_DIR, meta.storedFileName);
    if (!fs.existsSync(full)) {
      missing += 1;
    }
  }
  return missing;
}

function isSyntheticUser(u: StoredUser): boolean {
  const raw = u as unknown as Record<string, unknown>;
  return Boolean(raw.isBot || raw.isDemo || raw.isFake || raw.isSynthetic);
}

export function verifyBackupFile(fileName: string): BackupVerificationResult {
  const fullPath = resolveSafeBackupPath(fileName);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return {
      ok: false,
      fileName: String(fileName || ''),
      sizeBytes: 0,
      sha256: '',
      createdAt: '',
      ownerIntact: false,
      userCount: 0,
      vendorCount: 0,
      productCount: 0,
      orderCount: 0,
      feedPostCount: 0,
      missingMediaCount: 0,
      errors: ['Archivo de copia de seguridad no encontrado o nombre inválido.'],
    };
  }

  const stat = fs.statSync(fullPath);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const sha256 = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  const errors: string[] = [];

  let parsed: Partial<ServerDatabase> | null = null;
  try {
    parsed = JSON.parse(raw) as Partial<ServerDatabase>;
  } catch {
    errors.push('El archivo no contiene JSON válido.');
  }

  const users = Array.isArray(parsed?.users) ? parsed.users : [];
  const vendors = Array.isArray(parsed?.vendors) ? parsed.vendors : [];
  const products = Array.isArray(parsed?.products) ? parsed.products : [];
  const orders = Array.isArray(parsed?.orders) ? parsed.orders : [];
  const feedPosts = Array.isArray(parsed?.feedPosts) ? parsed.feedPosts : [];

  const ownerIntact = users.some((u) => u.role === 'OWNER' || u.id === 'usr-owner');
  if (!ownerIntact) {
    errors.push('No se encontró la cuenta OWNER en la copia de seguridad.');
  }
  if (!Array.isArray(parsed?.users) || users.length === 0) {
    errors.push('La copia de seguridad no contiene usuarios.');
  }
  if (!parsed?.settings) {
    errors.push('Falta la configuración de plataforma en la copia de seguridad.');
  }
  const missingUserIds = users.filter((u) => !u.id || !u.email || !u.role).length;
  if (missingUserIds > 0) {
    errors.push(`${missingUserIds} usuario(s) con campos de identidad incompletos.`);
  }

  const missingMediaCount = parsed ? countMissingMediaFiles(parsed) : 0;

  return {
    ok: errors.length === 0,
    fileName: path.basename(fullPath),
    sizeBytes: stat.size,
    sha256,
    createdAt: stat.mtime.toISOString(),
    ownerIntact,
    userCount: users.length,
    vendorCount: vendors.length,
    productCount: products.length,
    orderCount: orders.length,
    feedPostCount: feedPosts.length,
    missingMediaCount,
    errors,
  };
}

export function runDataProtectionAudit(inputDb?: ServerDatabase): DataProtectionAuditReport {
  const db = inputDb || getDb();
  const users = Array.isArray(db.users) ? db.users : [];
  const vendors = Array.isArray(db.vendors) ? db.vendors : [];
  const products = Array.isArray(db.products) ? db.products : [];
  const feedPosts = Array.isArray(db.feedPosts) ? db.feedPosts : [];
  const orders = Array.isArray(db.orders) ? db.orders : [];

  const ownerUsers = users.filter((u) => u.role === 'OWNER');
  const adminUsers = users.filter((u) => u.role === 'admin');
  const vendorUsers = users.filter((u) => u.role === 'vendedor');
  const buyerUsers = users.filter((u) => u.role === 'comprador');
  const artistUsers = users.filter((u) => u.accountProfileType === 'artista');

  const syntheticUsers = users.filter((u) => isSyntheticUser(u));
  const usersWithoutIdentity = users.filter((u) => !u.id || !u.email || !u.role);
  const ownerVendorIntact = vendors.some((v) => v.isOwnerAccount || v.id === 'ven-owner');
  const missingMediaReferences = countMissingMediaFiles(db);

  let mediaFilesCount = 0;
  try {
    if (fs.existsSync(FEED_MEDIA_DIR)) {
      mediaFilesCount = fs.readdirSync(FEED_MEDIA_DIR).filter((f) => !f.endsWith('.tmp')).length;
    }
  } catch {
    mediaFilesCount = 0;
  }

  let deliverableFilesCount = 0;
  try {
    if (fs.existsSync(DELIVERABLES_DIR)) {
      deliverableFilesCount = fs.readdirSync(DELIVERABLES_DIR).length;
    }
  } catch {
    deliverableFilesCount = 0;
  }

  const backups = listDatabaseBackups();
  const verifiedBackup = backups.find((b) => b.verified);
  const dbFileExists = fs.existsSync(DB_FILE_PATH);

  const checks: DataProtectionCheckItem[] = [
    {
      id: 'owner_intact',
      label: 'Cuenta OWNER y perfil oficial intactos',
      ok:
        ownerUsers.length >= 1 &&
        ownerVendorIntact &&
        Boolean(db.ownerProfile?.artistName),
      detail:
        ownerUsers.length >= 1
          ? `OWNER activo (${ownerUsers[0].email}) y perfil de creador verificado.`
          : 'No se encontró cuenta OWNER activa.',
    },
    {
      id: 'real_users_identity',
      label: 'Identidad real de compradores, vendedores, artistas y admins',
      ok: users.length >= 1 && usersWithoutIdentity.length === 0,
      detail: `${users.length} cuentas totales (${buyerUsers.length} compradores, ${vendorUsers.length} vendedores, ${artistUsers.length} artistas, ${adminUsers.length} admins).`,
    },
    {
      id: 'no_synthetic_accounts',
      label: 'Cero cuentas ficticias, bots o usuarios de demostración',
      ok: syntheticUsers.length === 0,
      detail:
        syntheticUsers.length === 0
          ? 'No se detectaron bots ni cuentas ficticias.'
          : `Se detectaron ${syntheticUsers.length} cuentas sintéticas.`,
    },
    {
      id: 'media_and_photos',
      label: 'Fotografías, portadas, Reels y entregables preservados',
      ok: missingMediaReferences === 0,
      detail:
        missingMediaReferences === 0
          ? `${mediaFilesCount} archivos multimedia y ${deliverableFilesCount} entregables disponibles sin referencias rotas.`
          : `Faltan ${missingMediaReferences} archivos referenciados en disco.`,
    },
    {
      id: 'catalog_and_plans',
      label: 'Productos, Reels, insignias y planes de vendedores activos',
      ok:
        Array.isArray(db.sellerPlans) &&
        db.sellerPlans.length >= 4 &&
        Array.isArray(db.categories) &&
        db.categories.length > 0 &&
        Array.isArray(db.genres) &&
        db.genres.length > 0,
      detail: `${products.length} productos, ${feedPosts.length} publicaciones/Reels y ${db.sellerPlans?.length || 0} planes configurados.`,
    },
    {
      id: 'configs_and_integrations',
      label: 'Configuraciones administrativas, pagos y recuperación intactas',
      ok: Boolean(db.settings && db.companyContacts && db.integrations),
      detail: 'Ajustes de comisiones, contactos de empresa y configuración de integraciones preservados.',
    },
    {
      id: 'recoverable_backups',
      label: 'Base de datos persistente y copias de seguridad verificadas',
      ok: dbFileExists && Boolean(verifiedBackup),
      detail: verifiedBackup
        ? `${backups.length} snapshot(s) disponibles · Último verificado: ${verifiedBackup.fileName}`
        : 'Base de datos activa; aún no hay snapshot verificado reciente.',
    },
  ];

  const allOk = checks.every((c) => c.ok);
  const checkedAt = new Date().toISOString();

  return {
    ok: allOk,
    checkedAt,
    databasePath: 'data/soundlab-store.json',
    summary: allOk
      ? 'Todas las verificaciones de protección permanente superadas sin pérdida de datos.'
      : 'Se detectaron observaciones de integridad que requieren revisión.',
    checks,
    stats: {
      totalUsers: users.length,
      ownerCount: ownerUsers.length,
      adminCount: adminUsers.length,
      vendorCount: vendorUsers.length,
      buyerCount: buyerUsers.length,
      artistCount: artistUsers.length,
      productsCount: products.length,
      feedPostsCount: feedPosts.length,
      ordersCount: orders.length,
      mediaFilesCount,
      deliverableFilesCount,
      missingMediaReferences,
      syntheticAccountsDetected: syntheticUsers.length,
      backupsCount: backups.length,
      latestVerifiedBackup: verifiedBackup?.fileName || null,
    },
  };
}

export function restoreDatabaseBackupSafely(
  fileName: string,
  actorUserId: string
): {
  verification: BackupVerificationResult;
  safetySnapshot: ReturnType<typeof createDatabaseBackup>;
  audit: DataProtectionAuditReport;
} {
  const verification = verifyBackupFile(fileName);
  if (!verification.ok) {
    throw new Error(
      `La copia "${fileName}" no superó la verificación de integridad: ${verification.errors.join(' ')}`
    );
  }

  const fullPath = resolveSafeBackupPath(fileName);
  if (!fullPath) {
    throw new Error('Ruta de copia de seguridad no permitida.');
  }

  const currentDb = getDb();
  // Mandatory safety snapshot of live DB before any restore operation
  const safetySnapshot = createDatabaseBackup(currentDb, 'pre-restore');

  const raw = fs.readFileSync(fullPath, 'utf8');
  const restored = JSON.parse(raw) as ServerDatabase;

  if (!Array.isArray(restored.auditLogs)) restored.auditLogs = [];
  restored.auditLogs.unshift({
    id: `aud-restore-${Date.now()}`,
    actorId: actorUserId,
    actorRole: 'OWNER',
    action: 'restauracion_copia_seguridad',
    targetType: 'database',
    targetId: verification.fileName,
    summary: `Restauración segura desde ${verification.fileName} (respaldo previo: ${safetySnapshot.fileName}).`,
    timestamp: new Date().toISOString(),
  });

  appendIntegrationLog(restored, {
    service: 'database',
    action: 'backup_restored',
    status: 'success',
    actorUserId,
    message: `Base de datos restaurada con seguridad desde ${verification.fileName}. Copia preventiva creada: ${safetySnapshot.fileName}.`,
    details: {
      restoredFrom: verification.fileName,
      sha256: verification.sha256,
      safetySnapshot: safetySnapshot.fileName,
    },
  });

  saveDb(restored, { allowVerifiedBackupRestore: true, skipAutoBackup: true });
  const audit = runDataProtectionAudit(restored);

  return {
    verification,
    safetySnapshot,
    audit,
  };
}
