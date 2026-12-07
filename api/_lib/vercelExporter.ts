import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';

export interface ProjectFileMeta {
  path: string;
  size: number;
  updatedAtMs: number;
  category: 'config' | 'frontend' | 'api' | 'firebase';
}

export interface ProjectManifest {
  generatedAt: string;
  totalFiles: number;
  totalBytes: number;
  vercelReady: boolean;
  vercelConfig: {
    framework: string;
    buildCommand: string;
    outputDirectory: string;
    functionsPattern: string;
  };
  envVarsNeeded: Array<{
    name: string;
    description: string;
    required: boolean;
  }>;
  files: ProjectFileMeta[];
}

const ALLOWED_ROOT_FILES = new Set([
  'package.json',
  'vercel.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  '.env.example',
  '.gitignore',
  'firestore.rules',
  'firebase-blueprint.json',
  'firebase-applet-config.json',
  'server.ts',
  'DEPLOY_VERCEL.md',
]);

const ALLOWED_DIRS = new Set(['src', 'api', 'public']);

const BLOCKED_BASENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  '.env.test',
  'node_modules',
  'dist',
  'build',
  '.git',
  '.vercel',
  '.DS_Store',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.crt',
  '.log',
]);

function isSafeRelativeFile(relPosix: string): boolean {
  const base = path.posix.basename(relPosix);
  if (BLOCKED_BASENAMES.has(base)) return false;
  if (base.startsWith('.env') && base !== '.env.example') return false;
  if (base.toLowerCase().includes('serviceaccount')) return false;
  const ext = path.posix.extname(base).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) return false;
  return true;
}

function classifyFile(relPosix: string): ProjectFileMeta['category'] {
  if (relPosix.startsWith('api/')) return 'api';
  if (relPosix.startsWith('src/') || relPosix === 'index.html') return 'frontend';
  if (
    relPosix.includes('firebase') ||
    relPosix === 'firestore.rules'
  ) {
    return 'firebase';
  }
  return 'config';
}

function scanAllowlistedFiles(projectRoot: string): Array<{
  relPath: string;
  absPath: string;
  size: number;
  updatedAtMs: number;
  category: ProjectFileMeta['category'];
}> {
  const resolvedRoot = path.resolve(projectRoot);
  const collected: Array<{
    relPath: string;
    absPath: string;
    size: number;
    updatedAtMs: number;
    category: ProjectFileMeta['category'];
  }> = [];

  for (const rootFile of ALLOWED_ROOT_FILES) {
    const abs = path.resolve(resolvedRoot, rootFile);
    if (!abs.startsWith(resolvedRoot + path.sep)) continue;
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (!stat.isFile()) continue;
    if (!isSafeRelativeFile(rootFile)) continue;
    collected.push({
      relPath: rootFile,
      absPath: abs,
      size: stat.size,
      updatedAtMs: Math.round(stat.mtimeMs),
      category: classifyFile(rootFile),
    });
  }

  const walkDir = (dirAbs: string, dirRelPosix: string) => {
    if (!dirAbs.startsWith(resolvedRoot + path.sep)) return;
    if (!fs.existsSync(dirAbs)) return;
    const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (BLOCKED_BASENAMES.has(entry.name)) continue;
      if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
      const childAbs = path.resolve(dirAbs, entry.name);
      if (!childAbs.startsWith(resolvedRoot + path.sep)) continue;
      const childRel = `${dirRelPosix}/${entry.name}`;
      if (!isSafeRelativeFile(childRel)) continue;

      if (entry.isDirectory()) {
        walkDir(childAbs, childRel);
      } else if (entry.isFile()) {
        const stat = fs.statSync(childAbs);
        collected.push({
          relPath: childRel,
          absPath: childAbs,
          size: stat.size,
          updatedAtMs: Math.round(stat.mtimeMs),
          category: classifyFile(childRel),
        });
      }
    }
  };

  for (const dirName of ALLOWED_DIRS) {
    const dirAbs = path.resolve(resolvedRoot, dirName);
    walkDir(dirAbs, dirName);
  }

  collected.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return collected;
}

export function getProjectManifest(projectRoot: string): ProjectManifest {
  const entries = scanAllowlistedFiles(projectRoot);
  const totalBytes = entries.reduce((sum, item) => sum + item.size, 0);

  let vercelConfig = {
    framework: 'vite',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    functionsPattern: 'api/**/*.ts',
  };

  const vercelJsonEntry = entries.find((e) => e.relPath === 'vercel.json');
  if (vercelJsonEntry) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(vercelJsonEntry.absPath, 'utf8'),
      ) as {
        framework?: string;
        buildCommand?: string;
        outputDirectory?: string;
      };
      vercelConfig = {
        framework: parsed.framework || 'vite',
        buildCommand: parsed.buildCommand || 'npm run build',
        outputDirectory: parsed.outputDirectory || 'dist',
        functionsPattern: 'api/**/*.ts',
      };
    } catch {
      // Keep default summary
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totalFiles: entries.length,
    totalBytes,
    vercelReady: Boolean(vercelJsonEntry && entries.some((e) => e.relPath === 'package.json')),
    vercelConfig,
    envVarsNeeded: [
      {
        name: 'GEMINI_API_KEY',
        description: 'Chave principal Gemini + chaves extras GEMINI_API_KEY_1..30 (failover automático)',
        required: true,
      },
      {
        name: 'CUSTOM_AI_API_KEY',
        description: 'Chave da API customizada principal + slots abertos CUSTOM_AI_API_KEY_1..30',
        required: false,
      },
      {
        name: 'CUSTOM_AI_MODEL',
        description: 'Modelo da API customizada (ex: Net) + CUSTOM_AI_MODEL_1..30',
        required: false,
      },
      {
        name: 'CUSTOM_AI_API_URL',
        description: 'URL principal + CUSTOM_AI_API_URL_1 até CUSTOM_AI_API_URL_10 (e até _30)',
        required: false,
      },
      {
        name: 'CUSTOM_AUDIO_API_URL',
        description: 'URL da API customizada de Áudio ultra-rápida (Whisper/transcrição + _1..10)',
        required: false,
      },
      {
        name: 'CUSTOM_AUDIO_API_KEY',
        description: 'Chave da API customizada de Áudio (+ CUSTOM_AUDIO_API_KEY_1..10)',
        required: false,
      },
      {
        name: 'CUSTOM_AUDIO_MODEL',
        description: 'Modelo da API de Áudio (padrão whisper-large-v3-turbo)',
        required: false,
      },
      {
        name: 'CEREBRAS_API_KEY',
        description: 'Chave Cerebras para respostas ultra-rápidas em milissegundos',
        required: false,
      },
      {
        name: 'ADMIN_ACCESS_PASSCODE',
        description: 'Senha master do painel Administrador Raimundo Netto (compatível com JHON_ADMIN_PASSCODE)',
        required: false,
      },
      {
        name: 'GPS_API_URL',
        description: 'URL principal + slots GPS_API_URL_1..10 para suas APIs customizadas de GPS e pontos turísticos',
        required: false,
      },
      {
        name: 'GPS_API_TOKEN',
        description: 'Token principal + GPS_API_TOKEN_1..10 (ou GPS_API_KEY_1..10) das APIs customizadas de GPS',
        required: false,
      },
      {
        name: 'GOOGLE_MAPS_API_KEY',
        description: 'Chave principal + GOOGLE_MAPS_API_KEY_1..10 do Google Maps Platform (failover automático + OpenStreetMap/Wikipédia)',
        required: false,
      },
      {
        name: 'JHON_BANK_PASSCODE',
        description: 'Senha do servidor para desbloquear o Banco Jhon',
        required: false,
      },
      {
        name: 'PWA_INSTALL_PASSCODE',
        description: 'Senha exclusiva no painel para usuários cadastrados instalarem o app PWA',
        required: false,
      },
      {
        name: 'SESSION_SECRET',
        description: 'Segredo longo e aleatório para tokens de sessão administrativa',
        required: false,
      },
    ],
    files: entries.map(({ relPath, size, updatedAtMs, category }) => ({
      path: relPath,
      size,
      updatedAtMs,
      category,
    })),
  };
}

export function readAllowlistedProjectFile(
  projectRoot: string,
  requestedRelPath: string,
): { path: string; content: string } | null {
  const normalizedPosix = requestedRelPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!normalizedPosix || normalizedPosix.includes('..')) {
    return null;
  }

  const entries = scanAllowlistedFiles(projectRoot);
  const match = entries.find((e) => e.relPath === normalizedPosix);
  if (!match) return null;

  const resolvedRoot = path.resolve(projectRoot);
  if (!match.absPath.startsWith(resolvedRoot + path.sep)) {
    return null;
  }

  const buf = fs.readFileSync(match.absPath);
  if (buf.length > 500_000) {
    return {
      path: match.relPath,
      content: '/* Arquivo grande demais para visualização prévia — incluído completo no pacote ZIP. */',
    };
  }
  return {
    path: match.relPath,
    content: buf.toString('utf8'),
  };
}

// --- Pure Node Standard ZIP Builder (CRC32 + DEFLATE) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(ms: number): { dosTime: number; dosDate: number } {
  const d = new Date(ms || Date.now());
  const year = Math.max(1980, d.getFullYear());
  const dosDate =
    ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const dosTime =
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  return { dosTime, dosDate };
}

export function buildVercelZipBuffer(projectRoot: string): Buffer {
  const entries = scanAllowlistedFiles(projectRoot);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const raw = fs.readFileSync(entry.absPath);
    const nameBuf = Buffer.from(entry.relPath, 'utf8');
    const crc = crc32(raw);
    const { dosTime, dosDate } = toDosTimeDate(entry.updatedAtMs);

    const deflated = raw.length > 64 ? deflateRawSync(raw) : raw;
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : raw;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, payload);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}
