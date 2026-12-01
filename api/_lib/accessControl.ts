import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export type PasscodeScope = 'bank' | 'admin' | 'pwa_install';

const FALLBACK_BANK_SALT = '6931a179280a468a02b4c15aa2c1a476';
const FALLBACK_BANK_HASH =
  '9b399c5a703712dae6087627f360b3a3458e621ee56ac9d48639aaeb1040a1ab';

const FALLBACK_ADMIN_SALT = '8c0a54c6903cdba06d26709cff851d9e';
const FALLBACK_ADMIN_HASH =
  '5548d344f1a887416562cf7e3cff7b941dc7b3115a2c81f0908adffeacaff9ac';

const FALLBACK_PWA_INSTALL_SALT = '2c35ff72a8485a8ce89902e414f69f14';
const FALLBACK_PWA_INSTALL_HASH =
  '6f93dc3e70db488c166e6ab066efe2e55aca536b31cebfd9b43ac425af3d884e';

const runtimeSessionSecret =
  process.env.SESSION_SECRET?.trim() || randomBytes(32).toString('hex');

function safeEqualStrings(a: string, b: string): boolean {
  const da = createHash('sha256').update(a).digest();
  const db = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, db);
}

function verifyScryptDigest(
  candidate: string,
  salt: string,
  expectedHex: string,
): boolean {
  const derived = scryptSync(candidate, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function verifyServerPasscode(
  scope: PasscodeScope,
  passcode: string,
): boolean {
  const clean = passcode.trim();
  if (!clean || clean.length > 128) return false;

  const envAdmin =
    process.env.ADMIN_ACCESS_PASSCODE?.trim() ||
    process.env.JHON_ADMIN_PASSCODE?.trim();

  if (scope === 'admin') {
    if (envAdmin) {
      return safeEqualStrings(clean, envAdmin);
    }
    return verifyScryptDigest(clean, FALLBACK_ADMIN_SALT, FALLBACK_ADMIN_HASH);
  }

  if (scope === 'pwa_install') {
    const envPwa = process.env.PWA_INSTALL_PASSCODE?.trim();
    if (envPwa) {
      return safeEqualStrings(clean, envPwa);
    }
    if (
      verifyScryptDigest(
        clean,
        FALLBACK_PWA_INSTALL_SALT,
        FALLBACK_PWA_INSTALL_HASH,
      )
    ) {
      return true;
    }
    if (envAdmin && safeEqualStrings(clean, envAdmin)) {
      return true;
    }
    return false;
  }

  // Bank lock can also be unlocked by the admin passcode or the bank passcode
  const envBank = process.env.JHON_BANK_PASSCODE?.trim();
  if (envBank && safeEqualStrings(clean, envBank)) return true;
  if (envAdmin && safeEqualStrings(clean, envAdmin)) return true;

  if (!envBank && verifyScryptDigest(clean, FALLBACK_BANK_SALT, FALLBACK_BANK_HASH)) {
    return true;
  }
  if (!envAdmin && verifyScryptDigest(clean, FALLBACK_ADMIN_SALT, FALLBACK_ADMIN_HASH)) {
    return true;
  }
  return false;
}

export function issueScopeToken(scope: PasscodeScope): string {
  const payload = Buffer.from(
    JSON.stringify({
      scope,
      exp: Date.now() + 8 * 60 * 60 * 1000,
    }),
  ).toString('base64url');
  const sig = createHmac('sha256', runtimeSessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyScopeToken(
  token: string,
  requiredScope: PasscodeScope,
): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = createHmac('sha256', runtimeSessionSecret)
    .update(payloadB64)
    .digest('base64url');
  if (!safeEqualStrings(sigB64, expectedSig)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { scope?: string; exp?: number };
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return false;
    }
    if (requiredScope === 'bank') {
      return parsed.scope === 'bank' || parsed.scope === 'admin';
    }
    if (requiredScope === 'pwa_install') {
      return parsed.scope === 'pwa_install' || parsed.scope === 'admin';
    }
    return parsed.scope === 'admin';
  } catch {
    return false;
  }
}
