import {
  issueScopeToken,
  verifyServerPasscode,
  type PasscodeScope,
} from '../_lib/accessControl.js';

interface ReqLike {
  method?: string;
  body?: {
    scope?: unknown;
    passcode?: unknown;
  };
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const { scope, passcode } = req.body ?? {};
  const validScope: PasscodeScope | null =
    scope === 'bank' || scope === 'admin' || scope === 'pwa_install'
      ? scope
      : null;

  if (!validScope || typeof passcode !== 'string' || !passcode.trim()) {
    return res.status(400).json({ error: 'Dados de verificação inválidos.' });
  }

  if (!verifyServerPasscode(validScope, passcode)) {
    return res.status(401).json({ ok: false, error: 'Senha incorreta.' });
  }

  const token = issueScopeToken(validScope);
  return res.status(200).json({ ok: true, scope: validScope, token });
}
