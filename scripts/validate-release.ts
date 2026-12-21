import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

type CheckStatus = 'PASS' | 'FAIL' | 'NOT EXECUTED';

interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
}

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');

const PROTECTED_REMOTE_PATHS = [
  'uploads/',
  'protected-products/',
  '.well-known/',
  '.user.ini',
  'php.ini',
  'api/firebase-public-config.json'
];

const NEVER_DEPLOY_FILES = [
  'server.ts',
  'server.js',
  '.env',
  '.env.local',
  '.env.production',
  'firebase-applet-config.json',
  'firestore.rules',
  'DRAFT_firestore.rules',
  'scripts/',
  'test-*.ts',
  'node_modules/'
];

function collectFilesRecursive(dir: string, predicate?: (fullPath: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, predicate));
    } else if (entry.isFile() && (!predicate || predicate(full))) {
      results.push(full);
    }
  }
  return results.sort();
}

function hasUtf8Bom(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function isPhpBinaryAvailable(): boolean {
  const res = spawnSync('php', ['-v'], { encoding: 'utf8' });
  return res.status === 0 && !res.error;
}

function main() {
  const results: CheckResult[] = [];
  const record = (name: string, status: CheckStatus, detail: string) => {
    results.push({ name, status, detail });
    console.log(`[${status}] ${name}: ${detail}`);
  };

  console.log('=== EIRVAN Release Reliability & PHP Safety Validator ===\n');

  // 1. Scan PHP files under public/ (and dist/ if present) for UTF-8 BOM & strict_types placement
  const publicPhpFiles = collectFilesRecursive(PUBLIC_DIR, f => f.toLowerCase().endsWith('.php'));
  const distPhpFiles = fs.existsSync(DIST_DIR)
    ? collectFilesRecursive(DIST_DIR, f => f.toLowerCase().endsWith('.php'))
    : [];
  const allPhpFiles = [...publicPhpFiles, ...distPhpFiles];

  if (publicPhpFiles.length === 0) {
    record('PHP discovery (public/)', 'FAIL', 'No PHP files found under public/.');
  } else {
    record('PHP discovery (public/)', 'PASS', `Found ${publicPhpFiles.length} PHP file(s) in public/.`);
  }

  const bomViolations: string[] = [];
  const strictTypesViolations: string[] = [];
  const leadingWhitespaceViolations: string[] = [];

  for (const file of allPhpFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const buf = fs.readFileSync(file);
    if (hasUtf8Bom(buf)) {
      bomViolations.push(rel);
      continue;
    }
    const text = buf.toString('utf8');
    if (!text.startsWith('<?php')) {
      leadingWhitespaceViolations.push(rel);
      continue;
    }
    const headerMatch = text.match(/^<\?php\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;/);
    if (!headerMatch) {
      strictTypesViolations.push(rel);
    }
  }

  record(
    'PHP UTF-8 BOM check',
    bomViolations.length === 0 ? 'PASS' : 'FAIL',
    bomViolations.length === 0
      ? `0 BOM violations across ${allPhpFiles.length} PHP file(s).`
      : `UTF-8 BOM detected in: ${bomViolations.join(', ')}`
  );

  record(
    'PHP leading bytes before <?php',
    leadingWhitespaceViolations.length === 0 ? 'PASS' : 'FAIL',
    leadingWhitespaceViolations.length === 0
      ? `All ${allPhpFiles.length} PHP file(s) start directly with <?php.`
      : `Unexpected bytes/whitespace before <?php in: ${leadingWhitespaceViolations.join(', ')}`
  );

  record(
    'PHP declare(strict_types=1) placement',
    strictTypesViolations.length === 0 ? 'PASS' : 'FAIL',
    strictTypesViolations.length === 0
      ? `All ${allPhpFiles.length} PHP file(s) declare strict_types=1 immediately after <?php.`
      : `Missing/misplaced declare(strict_types=1); in: ${strictTypesViolations.join(', ')}`
  );

  // 2. Check critical feed & sitemap files for BOM
  const xmlFiles = [
    ...collectFilesRecursive(PUBLIC_DIR, f => /\.(xml|htaccess)$/i.test(f)),
    ...(fs.existsSync(DIST_DIR) ? collectFilesRecursive(DIST_DIR, f => /\.(xml|htaccess)$/i.test(f)) : [])
  ];
  const xmlBomViolations = xmlFiles
    .filter(f => hasUtf8Bom(fs.readFileSync(f)))
    .map(f => path.relative(ROOT, f).replace(/\\/g, '/'));
  record(
    'XML / .htaccess UTF-8 BOM check',
    xmlBomViolations.length === 0 ? 'PASS' : 'FAIL',
    xmlBomViolations.length === 0
      ? `0 BOM violations across ${xmlFiles.length} XML/.htaccess file(s).`
      : `UTF-8 BOM detected in: ${xmlBomViolations.join(', ')}`
  );

  // 2b. Static PHP delimiter, string balance & missing-sigil loop scanner (catches e.g. `p++` even without `php` CLI)
  const staticPhpSyntaxViolations: string[] = [];
  for (const file of allPhpFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    const stack: Array<{ ch: string; line: number }> = [];
    const codeChunks: string[] = [];
    let codeLine = 1;
    let i = 0;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (ch === '\n') {
        codeChunks.push('\n');
        codeLine++;
        i++;
        continue;
      }
      if (src.startsWith('//', i) || ch === '#') {
        const end = src.indexOf('\n', i);
        i = end === -1 ? n : end;
        continue;
      }
      if (src.startsWith('/*', i)) {
        const end = src.indexOf('*/', i + 2);
        if (end === -1) {
          staticPhpSyntaxViolations.push(`${rel}: unclosed block comment starting at line ${codeLine}`);
          break;
        }
        const newlines = src.slice(i, end + 2).split('\n').length - 1;
        codeLine += newlines;
        codeChunks.push('\n'.repeat(newlines));
        i = end + 2;
        continue;
      }
      if (src.startsWith('<<<', i)) {
        const hm = src.slice(i).match(/^<<<[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1\r?\n/);
        if (hm) {
          const tag = hm[2];
          const startLine = codeLine;
          codeLine++;
          codeChunks.push('\n');
          const bodyStart = i + hm[0].length;
          const endRx = new RegExp(`^[ \\t]*${tag};?[ \\t]*$`, 'm');
          const em = endRx.exec(src.slice(bodyStart));
          if (!em) {
            staticPhpSyntaxViolations.push(`${rel}: unclosed heredoc ${tag} at line ${startLine}`);
            break;
          }
          const bodyEnd = bodyStart + em.index + em[0].length;
          const newlines = src.slice(bodyStart, bodyEnd).split('\n').length - 1;
          codeLine += newlines;
          codeChunks.push('\n'.repeat(newlines));
          i = bodyEnd;
          continue;
        }
      }
      if (ch === "'" || ch === '"') {
        const quote = ch;
        const startLine = codeLine;
        i++;
        let closed = false;
        while (i < n) {
          if (src[i] === '\\') {
            if (src[i + 1] === '\n') {
              codeLine++;
              codeChunks.push('\n');
            }
            i += 2;
            continue;
          }
          if (src[i] === '\n') {
            codeLine++;
            codeChunks.push('\n');
          }
          if (src[i] === quote) {
            closed = true;
            i++;
            break;
          }
          i++;
        }
        if (!closed) {
          staticPhpSyntaxViolations.push(`${rel}: unclosed string literal starting at line ${startLine}`);
          break;
        }
        codeChunks.push('""');
        continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') {
        stack.push({ ch, line: codeLine });
      } else if (ch === ')' || ch === ']' || ch === '}') {
        const expected = ch === ')' ? '(' : ch === ']' ? '[' : '{';
        const top = stack[stack.length - 1];
        if (!top || top.ch !== expected) {
          staticPhpSyntaxViolations.push(`${rel}: mismatched '${ch}' at line ${codeLine}`);
        } else {
          stack.pop();
        }
      }
      codeChunks.push(ch);
      i++;
    }
    if (stack.length > 0) {
      staticPhpSyntaxViolations.push(`${rel}: unclosed '${stack[stack.length - 1].ch}' from line ${stack[stack.length - 1].line}`);
    }

    const strippedCodeLines = codeChunks.join('').split('\n');
    strippedCodeLines.forEach((lineText, idx) => {
      if (/(?<![$\w])(?:[A-Za-z_][A-Za-z0-9_]*\s*(?:\+\+|--)|(?:\+\+|--)\s*[A-Za-z_][A-Za-z0-9_]*)/.test(lineText)) {
        staticPhpSyntaxViolations.push(`${rel}:${idx + 1}: missing '$' sigil on increment/decrement (${lineText.trim()})`);
      }
      if (/\bfunction\b[^(]*\([^)]*(?<![?|])\b(?:string|int|float|bool|array|callable|object|iterable)\s+\$[A-Za-z_]\w*\s*=\s*null\b/.test(lineText)) {
        staticPhpSyntaxViolations.push(`${rel}:${idx + 1}: implicitly nullable parameter (deprecated in PHP 8.4+)`);
      }
      if (/\b(?:utf8_encode|utf8_decode|create_function)\s*\(/.test(lineText)) {
        staticPhpSyntaxViolations.push(`${rel}:${idx + 1}: deprecated/removed PHP 8.x function`);
      }
    });
  }

  record(
    'PHP static delimiter & syntax hazard scan',
    staticPhpSyntaxViolations.length === 0 ? 'PASS' : 'FAIL',
    staticPhpSyntaxViolations.length === 0
      ? `0 delimiter, missing-sigil loop, or PHP 8.5 syntax hazards across ${allPhpFiles.length} PHP file(s).`
      : staticPhpSyntaxViolations.join(' | ')
  );

  // 3. Optional PHP CLI syntax check (php -l) — honest NOT EXECUTED when PHP binary is absent
  if (isPhpBinaryAvailable()) {
    const syntaxErrors: string[] = [];
    for (const file of allPhpFiles) {
      const lint = spawnSync('php', ['-l', file], { encoding: 'utf8' });
      if (lint.status !== 0) {
        syntaxErrors.push(`${path.relative(ROOT, file)}: ${(lint.stderr || lint.stdout || '').trim()}`);
      }
    }
    record(
      'PHP CLI syntax check (php -l)',
      syntaxErrors.length === 0 ? 'PASS' : 'FAIL',
      syntaxErrors.length === 0
        ? `php -l passed on all ${allPhpFiles.length} PHP file(s).`
        : `Syntax errors: ${syntaxErrors.join(' | ')}`
    );
  } else {
    record(
      'PHP CLI syntax check (php -l)',
      'NOT EXECUTED',
      'php CLI binary is not installed in this environment. Run `php -l` on IONOS or a PHP 8.x host before release.'
    );
  }

  // 4. Validate .htaccess dynamic sitemap & RSS rewrite rules
  const htaccessPath = path.join(PUBLIC_DIR, '.htaccess');
  if (!fs.existsSync(htaccessPath)) {
    record('.htaccess dynamic feed rewrites', 'FAIL', 'public/.htaccess is missing.');
  } else {
    const htaccess = fs.readFileSync(htaccessPath, 'utf8');
    const hasSitemapRule = /RewriteRule\s+\^sitemap\\\.xml\$\s+\/api\/feed-dynamic\.php\?type=sitemap\s+\[L\]/.test(htaccess);
    const hasRssRule = /RewriteRule\s+\^\(rss\|feed\)\\\.xml\$\s+\/api\/feed-dynamic\.php\?type=rss\s+\[L\]/.test(htaccess);
    const blocksProtected = /RewriteRule\s+\^protected-products/.test(htaccess);
    const blocksUploadsPhp = /RewriteRule\s+\^uploads\/.*\\\.?\(?php/.test(htaccess);
    const ok = hasSitemapRule && hasRssRule && blocksProtected && blocksUploadsPhp;
    record(
      '.htaccess dynamic feed & security rules',
      ok ? 'PASS' : 'FAIL',
      `sitemap=${hasSitemapRule}, rss/feed=${hasRssRule}, protected-products=${blocksProtected}, uploads-script-block=${blocksUploadsPhp}`
    );
  }

  // 5. dist/ artifact checks & safety manifest
  if (!fs.existsSync(DIST_DIR)) {
    record(
      'dist/ release artifact inspection',
      'NOT EXECUTED',
      'dist/ directory does not exist yet. Run `npm run build` first to verify dist/ artifacts and generate SHA-256 manifest summary.'
    );
  } else {
    const distFiles = collectFilesRecursive(DIST_DIR);
    const requiredDistEntries = [
      'index.html',
      '.htaccess',
      'sitemap.xml',
      'rss.xml',
      'feed.xml',
      'api/feed-dynamic.php',
      'api/article-ssr.php',
      'api/list.php',
      'api/upload.php',
      'api/delete.php'
    ];
    const missingDist = requiredDistEntries.filter(rel => !fs.existsSync(path.join(DIST_DIR, rel)));
    record(
      'dist/ required release files',
      missingDist.length === 0 ? 'PASS' : 'FAIL',
      missingDist.length === 0
        ? `All ${requiredDistEntries.length} required files present (${distFiles.length} total files in dist/).`
        : `Missing required dist/ file(s): ${missingDist.join(', ')}`
    );

    const leakedForbidden = distFiles
      .map(f => path.relative(DIST_DIR, f).replace(/\\/g, '/'))
      .filter(rel =>
        rel === 'server.js' ||
        rel === 'server.ts' ||
        rel === 'firebase-applet-config.json' ||
        rel.endsWith('.rules') ||
        /(^|\/)\.env(\.|$)/i.test(rel)
      );
    record(
      'dist/ forbidden file exclusion',
      leakedForbidden.length === 0 ? 'PASS' : 'FAIL',
      leakedForbidden.length === 0
        ? 'No server secrets, .env files, or Firestore rules leaked into dist/.'
        : `Forbidden file(s) found inside dist/: ${leakedForbidden.join(', ')}`
    );

    const keyHashes = ['api/feed-dynamic.php', 'api/article-ssr.php', '.htaccess', 'index.html', 'sitemap.xml', 'rss.xml', 'feed.xml']
      .filter(rel => fs.existsSync(path.join(DIST_DIR, rel)))
      .map(rel => `${rel}: ${sha256File(path.join(DIST_DIR, rel)).slice(0, 16)}...`);
    record(
      'dist/ SHA-256 key artifact digest',
      'PASS',
      keyHashes.join(' | ')
    );

    const feedSrc = path.join(PUBLIC_DIR, 'api/feed-dynamic.php');
    const feedDist = path.join(DIST_DIR, 'api/feed-dynamic.php');
    if (fs.existsSync(feedSrc) && fs.existsSync(feedDist)) {
      const same = sha256File(feedSrc) === sha256File(feedDist);
      record(
        'dist/api/feed-dynamic.php parity with public/',
        same ? 'PASS' : 'FAIL',
        same
          ? `Exact SHA-256 match (${sha256File(feedDist)}).`
          : 'dist/api/feed-dynamic.php differs from public/api/feed-dynamic.php!'
      );
    }
  }

  console.log('\n--- Deployment Safety Reference ---');
  console.log('Protected remote IONOS paths (NEVER mirror/delete):', PROTECTED_REMOTE_PATHS.join(', '));
  console.log('Local-only / never-deploy artifacts:', NEVER_DEPLOY_FILES.join(', '));

  const passed = results.filter(r => r.status === 'PASS').length;
  const failed = results.filter(r => r.status === 'FAIL').length;
  const notExecuted = results.filter(r => r.status === 'NOT EXECUTED').length;

  console.log(`\nSummary: ${passed} PASS, ${failed} FAIL, ${notExecuted} NOT EXECUTED`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
