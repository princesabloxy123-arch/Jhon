import { verifyScopeToken } from '../_lib/accessControl.js';
import {
  buildVercelZipBuffer,
  getProjectManifest,
  readAllowlistedProjectFile,
} from '../_lib/vercelExporter.js';

interface ReqLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}

interface ResLike {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => {
    json: (body: unknown) => void;
    send: (body: Buffer) => void;
  };
}

function extractBearerToken(req: ReqLike): string {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const token = extractBearerToken(req);
  if (!token || !verifyScopeToken(token, 'admin')) {
    return res
      .status(401)
      .json({ error: 'Acesso restrito ao administrador autenticado.' });
  }

  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction || 'manifest';
  const projectRoot = process.cwd();

  if (action === 'zip') {
    const zipBuffer = buildVercelZipBuffer(projectRoot);
    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="jhon-ia-vercel-${dateTag}.zip"`,
    );
    return res.status(200).send(zipBuffer);
  }

  if (action === 'file') {
    const rawPath = req.query?.path;
    const filePath = Array.isArray(rawPath) ? rawPath[0] : rawPath || '';
    const file = readAllowlistedProjectFile(projectRoot, filePath);
    if (!file) {
      return res.status(404).json({ error: 'Arquivo não encontrado ou não permitido.' });
    }
    return res.status(200).json(file);
  }

  const manifest = getProjectManifest(projectRoot);
  return res.status(200).json(manifest);
}
