import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ProtectedManifestFileEntry {
  id: string;
  fileName: string;
  label?: string;
  format?: string;
  storageKey: string;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
  isSample: boolean;
  isPrimary: boolean;
  uploadedAt: string;
  uploadedByUid?: string;
}

export interface ProtectedProductManifest {
  productId: string;
  updatedAt: string;
  files: ProtectedManifestFileEntry[];
}

function normalizeContainmentPath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const trimmed = resolved.replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? trimmed.toLowerCase() : trimmed;
}

export function isProtectedPathInsideBase(targetPath: string, baseDir: string): boolean {
  const normTarget = normalizeContainmentPath(targetPath);
  const normBase = normalizeContainmentPath(baseDir);
  if (!normTarget || !normBase) {
    return false;
  }
  return normTarget.startsWith(normBase + path.sep);
}

export function assertSafeProtectedDirectory(dirPath: string, label = 'protected directory'): string | null {
  const resolved = path.resolve(dirPath);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(resolved);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error(`Security refusal: symbolic link or invalid directory detected at ${label}.`);
  }

  const realDir = fs.realpathSync(resolved);
  const realStat = fs.lstatSync(realDir);
  if (realStat.isSymbolicLink() || !realStat.isDirectory()) {
    throw new Error(`Security refusal: symbolic link resolved at ${label}.`);
  }

  const parentDir = path.dirname(resolved);
  const baseLower = path.basename(resolved).toLowerCase();
  if (baseLower === 'files' || baseLower === 'manifest' || baseLower === 'cache') {
    const parentStat = fs.lstatSync(parentDir);
    if (parentStat.isSymbolicLink()) {
      throw new Error(`Security refusal: symbolic link ancestor detected at ${label}.`);
    }
  }
  const realParentDir = fs.realpathSync(parentDir);
  if (normalizeContainmentPath(path.dirname(realDir)) !== normalizeContainmentPath(realParentDir)) {
    throw new Error(`Security refusal: symbolic link ancestor detected at ${label}.`);
  }

  return realDir;
}

export function assertNoSymlinkPath(targetPath: string, label = 'path'): void {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Security refusal: symbolic link detected at ${label}.`);
    }
  } catch (err: any) {
    if (err?.code !== 'ENOENT') {
      throw err;
    }
  }
}

export function safeUnlinkProtectedFile(
  targetPath: string,
  allowedParentDir: string
): { deleted: boolean; missing: boolean } {
  const realParent = assertSafeProtectedDirectory(allowedParentDir, path.basename(allowedParentDir) || 'protected directory');

  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(targetPath);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return { deleted: false, missing: true };
    }
    throw err;
  }

  if (stat.isSymbolicLink()) {
    throw new Error(`Security refusal: will not delete symbolic link "${path.basename(targetPath)}".`);
  }

  if (!stat.isFile()) {
    throw new Error(`Refusing to delete non-file target "${path.basename(targetPath)}".`);
  }

  if (!realParent) {
    throw new Error('Security refusal: allowed protected directory does not exist.');
  }

  const realTarget = fs.realpathSync(targetPath);
  if (!isProtectedPathInsideBase(realTarget, realParent)) {
    throw new Error('Security refusal: target file resolves outside allowed protected directory.');
  }

  fs.unlinkSync(realTarget);
  return { deleted: true, missing: false };
}

export function atomicWriteFileSync(targetPath: string, data: string | Buffer): void {
  assertSafeProtectedDirectory(path.dirname(targetPath), path.basename(path.dirname(targetPath)) || 'directory');
  assertNoSymlinkPath(targetPath, path.basename(targetPath));
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  assertSafeProtectedDirectory(dir, path.basename(dir) || 'directory');
  const tmpPath = `${targetPath}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function readProtectedManifestSafe(
  manifestPath: string,
  productId: string
): ProtectedProductManifest {
  assertSafeProtectedDirectory(path.dirname(manifestPath), 'manifest directory');
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return { productId, updatedAt: '', files: [] };
    }
    throw err;
  }

  if (stat.isSymbolicLink()) {
    throw new Error('Security refusal: manifest path is a symbolic link.');
  }

  const raw = fs.readFileSync(manifestPath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<ProtectedProductManifest>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.files)) {
    throw new Error('Corrupt protected product manifest JSON.');
  }
  return {
    productId: typeof parsed.productId === 'string' && parsed.productId ? parsed.productId : productId,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    files: parsed.files,
  };
}

export function commitProtectedProductUpload(params: {
  filesDir: string;
  manifestDir: string;
  productId: string;
  fileId: string;
  replaceFileId?: string;
  storageKey: string;
  fileBytes: Buffer;
  entry: ProtectedManifestFileEntry;
  isPrimary: boolean;
  manifestWriter?: (manifestPath: string, content: string) => void;
}): { manifest: ProtectedProductManifest; deletedOldKeys: string[] } {
  const {
    filesDir,
    manifestDir,
    productId,
    fileId,
    replaceFileId,
    storageKey,
    fileBytes,
    entry,
    isPrimary,
    manifestWriter = atomicWriteFileSync,
  } = params;

  assertSafeProtectedDirectory(filesDir, 'protected files directory');
  assertSafeProtectedDirectory(manifestDir, 'protected manifest directory');
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(manifestDir, { recursive: true });
  assertSafeProtectedDirectory(filesDir, 'protected files directory');
  assertSafeProtectedDirectory(manifestDir, 'protected manifest directory');

  const manifestPath = path.join(manifestDir, `${productId}.json`);
  const existingManifest = readProtectedManifestSafe(manifestPath, productId);

  const newBinaryPath = path.join(filesDir, path.basename(storageKey));
  atomicWriteFileSync(newBinaryPath, fileBytes);

  const nextFiles: ProtectedManifestFileEntry[] = [];
  const oldStorageKeysToDelete: string[] = [];

  for (const existing of existingManifest.files) {
    if (!existing?.id) continue;
    if (existing.id === fileId || (replaceFileId && existing.id === replaceFileId)) {
      if (typeof existing.storageKey === 'string' && existing.storageKey) {
        if (path.basename(existing.storageKey) !== path.basename(storageKey)) {
          oldStorageKeysToDelete.push(path.basename(existing.storageKey));
        }
      }
      continue;
    }
    nextFiles.push(isPrimary ? { ...existing, isPrimary: false } : existing);
  }

  nextFiles.push(entry);
  const nextManifest: ProtectedProductManifest = {
    productId,
    updatedAt: entry.uploadedAt,
    files: nextFiles,
  };

  try {
    manifestWriter(manifestPath, JSON.stringify(nextManifest, null, 2));
  } catch (err) {
    // Roll back ONLY the new binary; preserve prior manifest and prior files
    try {
      safeUnlinkProtectedFile(newBinaryPath, filesDir);
    } catch {
      // Best-effort cleanup
    }
    throw err;
  }

  const deletedOldKeys: string[] = [];
  for (const oldKey of oldStorageKeysToDelete) {
    const oldTarget = path.join(filesDir, path.basename(oldKey));
    const res = safeUnlinkProtectedFile(oldTarget, filesDir);
    if (res.deleted) deletedOldKeys.push(oldKey);
  }

  return { manifest: nextManifest, deletedOldKeys };
}

export function deleteProtectedProductEntries(params: {
  filesDir: string;
  manifestDir: string;
  productId: string;
  fileId?: string;
  deleteAll: boolean;
}): { deletedKeys: string[]; deletedManifest: boolean } {
  const { filesDir, manifestDir, productId, fileId, deleteAll } = params;
  assertSafeProtectedDirectory(manifestDir, 'protected manifest directory');
  assertSafeProtectedDirectory(filesDir, 'protected files directory');
  const manifestPath = path.join(manifestDir, `${productId}.json`);

  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return { deletedKeys: [], deletedManifest: false };
    }
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error('Security refusal: manifest path is a symbolic link.');
  }

  const manifest = readProtectedManifestSafe(manifestPath, productId);
  const remaining: ProtectedManifestFileEntry[] = [];
  const keysToDelete: string[] = [];

  for (const entry of manifest.files) {
    if (deleteAll || (fileId && entry.id === fileId)) {
      if (typeof entry.storageKey === 'string' && entry.storageKey) {
        keysToDelete.push(path.basename(entry.storageKey));
      }
      continue;
    }
    remaining.push(entry);
  }

  if (!deleteAll) {
    // Persist updated manifest BEFORE removing disk binary
    const updatedManifest: ProtectedProductManifest = {
      productId,
      updatedAt: new Date().toISOString(),
      files: remaining,
    };
    atomicWriteFileSync(manifestPath, JSON.stringify(updatedManifest, null, 2));
  } else {
    // Pre-check all target files + manifest for symlinks before deleting
    for (const key of keysToDelete) {
      assertNoSymlinkPath(path.join(filesDir, key), key);
    }
  }

  const deletedKeys: string[] = [];
  for (const key of keysToDelete) {
    const target = path.join(filesDir, key);
    const res = safeUnlinkProtectedFile(target, filesDir);
    if (res.deleted) deletedKeys.push(key);
  }

  let deletedManifest = false;
  if (deleteAll) {
    const mRes = safeUnlinkProtectedFile(manifestPath, manifestDir);
    deletedManifest = mRes.deleted;
  }

  return { deletedKeys, deletedManifest };
}
