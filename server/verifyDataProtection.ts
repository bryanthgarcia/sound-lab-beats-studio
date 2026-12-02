import fs from 'node:fs';
import { runDataProtectionAudit } from './dataProtection.ts';
import { createDatabaseBackup } from './integrations.ts';
import { DB_FILE_PATH, getDb } from './store.ts';

const dbExistedBefore = fs.existsSync(DB_FILE_PATH);
const db = getDb();
let audit = runDataProtectionAudit(db);

if (!audit.stats.latestVerifiedBackup && dbExistedBefore) {
  createDatabaseBackup(db, 'verify');
  audit = runDataProtectionAudit(db);
}

console.log('=== VERIFICACIÓN PERMANENTE DE PROTECCIÓN DE DATOS – SOUND LAB BEATS ===');
console.log(`Estado general: ${audit.ok ? 'OK (PROTEGIDO)' : 'CON OBSERVACIONES'}`);
console.log(`Fecha verificación: ${audit.checkedAt}`);
for (const check of audit.checks) {
  console.log(`  [${check.ok ? 'OK' : 'WARN'}] ${check.label}: ${check.detail}`);
}
console.log('Resumen numérico:', JSON.stringify(audit.stats));

if (!audit.ok) {
  process.exitCode = 1;
}
