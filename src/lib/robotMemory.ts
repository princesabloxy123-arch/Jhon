import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from './firebase';
import type {
  AdminConfig,
  AssistantTask,
  AssistantTaskCategory,
  AssistantTaskStatus,
  ConversationMessage,
  CosmicPaletteId,
  ExpressionMode,
  GroundingLink,
  PlatformConfig,
  PlatformUser,
  PublishedSite,
  UserProfile,
  WorkspaceArtifact,
} from '../types/hologram';

export const OWNER_EMAIL = 'hismiler35@gmail.com';
export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  robotName: 'Jhon',
  robotPersonalityPrompt: '',
  palette: 'cyan',
  expression: 'contemplation',
  universeSpeed: 1.0,
  holoDensity: 1.0,
  autoOrbit: false,
  maxFreeSearches: 50,
  adminWhatsapp: '96 98115-3517',
  adminOwnerName: 'Raimundo Netto',
  pixKey: '330.048.558.44',
  pixBank: 'Conta Caixa (Caixa Econômica Federal)',
  updatedAtMs: Date.now(),
};
const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export function isVerifiedUser(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export function isOwnerAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === OWNER_EMAIL);
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const raw = `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 120);
}

function assertValidId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!SAFE_ID_REGEX.test(clean)) {
    throw new Error('Identificador inválido.');
  }
  return clean;
}

function sanitizeLinks(links: GroundingLink[]): GroundingLink[] {
  const clean: GroundingLink[] = [];
  for (const item of links) {
    if (!item || typeof item.uri !== 'string') continue;
    try {
      const parsed = new URL(item.uri);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      clean.push({
        title: String(item.title || parsed.hostname).slice(0, 200),
        uri: parsed.toString().slice(0, 1000),
      });
      if (clean.length >= 12) break;
    } catch {
      // Ignore invalid URL
    }
  }
  return clean;
}

function sanitizeAdminConfig(cfg: AdminConfig): AdminConfig {
  return {
    businessName: String(cfg.businessName || 'Minha Empresa').slice(0, 120),
    headline: String(cfg.headline || 'Sistema Inteligente').slice(0, 200),
    subheadline: String(cfg.subheadline || '').slice(0, 400),
    primaryColor: String(cfg.primaryColor || '#38bdf8').slice(0, 24),
    contactInfo: String(cfg.contactInfo || '').slice(0, 160),
    footerText: String(cfg.footerText || '').slice(0, 200),
    modules: Array.isArray(cfg.modules)
      ? cfg.modules.map((m) => String(m).slice(0, 80)).slice(0, 30)
      : [],
  };
}

export function subscribeRobotMemory(
  userId: string,
  onMessages: (messages: ConversationMessage[]) => void,
  onArtifacts: (artifacts: WorkspaceArtifact[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isVerifiedUser()) {
    return () => {};
  }

  const safeUid = assertValidId(userId);
  const messagesPath = `users/${safeUid}/conversations`;
  const artifactsPath = `users/${safeUid}/artifacts`;

  const messagesQuery = query(
    collection(db, messagesPath),
    orderBy('createdAt', 'asc'),
    limit(100),
  );

  const artifactsQuery = query(
    collection(db, artifactsPath),
    orderBy('createdAt', 'desc'),
    limit(40),
  );

  const unsubMessages = onSnapshot(
    messagesQuery,
    (snapshot) => {
      const list: ConversationMessage[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as Timestamp | null | undefined;
        return {
          id: d.id,
          role: data.role === 'user' ? 'user' : 'robot',
          text: String(data.text ?? ''),
          hasArtifact: Boolean(data.hasArtifact),
          artifactId:
            typeof data.artifactId === 'string' ? data.artifactId : undefined,
          createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        };
      });
      onMessages(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );

  const unsubArtifacts = onSnapshot(
    artifactsQuery,
    (snapshot) => {
      const list: WorkspaceArtifact[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as Timestamp | null | undefined;
        const rawMode = String(data.mode ?? 'document');
        const mode: WorkspaceArtifact['mode'] =
          rawMode === 'preview' ||
          rawMode === 'terminal' ||
          rawMode === 'links' ||
          rawMode === 'document'
            ? rawMode
            : 'document';

        return {
          id: d.id,
          title: String(data.title ?? 'Registro'),
          mode,
          htmlContent:
            typeof data.htmlContent === 'string' ? data.htmlContent : undefined,
          codeOrTerminal:
            typeof data.codeOrTerminal === 'string'
              ? data.codeOrTerminal
              : undefined,
          summary: String(data.summary ?? ''),
          links: Array.isArray(data.links)
            ? sanitizeLinks(data.links as GroundingLink[])
            : [],
          createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        };
      });
      onArtifacts(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, artifactsPath);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );

  return () => {
    unsubMessages();
    unsubArtifacts();
  };
}

export function subscribePublishedSites(
  userId: string,
  onSites: (sites: PublishedSite[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isVerifiedUser()) {
    return () => {};
  }

  const safeUid = assertValidId(userId);
  const sitesPath = 'published_sites';

  const sitesQuery = query(
    collection(db, sitesPath),
    where('ownerId', '==', safeUid),
    limit(50),
  );

  const unsub = onSnapshot(
    sitesQuery,
    (snapshot) => {
      const list: PublishedSite[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const createdTs = data.createdAt as Timestamp | null | undefined;
          const updatedTs = data.updatedAt as Timestamp | null | undefined;
          const cfg = (data.adminConfig ?? {}) as Partial<AdminConfig>;
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? ''),
            title: String(data.title ?? 'Site Gerado'),
            category: String(data.category ?? 'Sistema'),
            htmlContent: String(data.htmlContent ?? ''),
            adminConfig: sanitizeAdminConfig({
              businessName: cfg.businessName ?? 'Minha Empresa',
              headline: cfg.headline ?? String(data.title ?? 'Sistema'),
              subheadline: cfg.subheadline ?? '',
              primaryColor: cfg.primaryColor ?? '#38bdf8',
              contactInfo: cfg.contactInfo ?? '',
              footerText: cfg.footerText ?? '',
              modules: Array.isArray(cfg.modules) ? cfg.modules : [],
            }),
            isPublished: Boolean(data.isPublished),
            createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
            updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onSites(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, sitesPath);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );

  return unsub;
}

export async function getPublishedSiteById(
  siteId: string,
): Promise<PublishedSite | null> {
  const safeId = assertValidId(siteId);
  const path = `published_sites/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'published_sites', safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const createdTs = data.createdAt as Timestamp | null | undefined;
    const updatedTs = data.updatedAt as Timestamp | null | undefined;
    const cfg = (data.adminConfig ?? {}) as Partial<AdminConfig>;
    return {
      id: snap.id,
      ownerId: String(data.ownerId ?? ''),
      title: String(data.title ?? 'Site Gerado'),
      category: String(data.category ?? 'Sistema'),
      htmlContent: String(data.htmlContent ?? ''),
      adminConfig: sanitizeAdminConfig({
        businessName: cfg.businessName ?? 'Minha Empresa',
        headline: cfg.headline ?? String(data.title ?? 'Sistema'),
        subheadline: cfg.subheadline ?? '',
        primaryColor: cfg.primaryColor ?? '#38bdf8',
        contactInfo: cfg.contactInfo ?? '',
        footerText: cfg.footerText ?? '',
        modules: Array.isArray(cfg.modules) ? cfg.modules : [],
      }),
      isPublished: Boolean(data.isPublished),
      createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
      updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePublishedSiteToDb(
  userId: string,
  site: PublishedSite,
  isUpdate = false,
): Promise<void> {
  if (!isVerifiedUser()) return;

  const safeUid = assertValidId(userId);
  const safeSiteId = assertValidId(site.id);
  const path = `published_sites/${safeSiteId}`;
  const cleanCfg = sanitizeAdminConfig(site.adminConfig);

  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'published_sites', safeSiteId), {
        title: site.title.trim().slice(0, 160) || 'Site Gerado',
        category: site.category.trim().slice(0, 60) || 'Sistema',
        htmlContent: site.htmlContent.slice(0, 150000),
        adminConfig: cleanCfg,
        isPublished: Boolean(site.isPublished),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'published_sites', safeSiteId), {
        ownerId: safeUid,
        title: site.title.trim().slice(0, 160) || 'Site Gerado',
        category: site.category.trim().slice(0, 60) || 'Sistema',
        htmlContent: site.htmlContent.slice(0, 150000),
        adminConfig: cleanCfg,
        isPublished: Boolean(site.isPublished),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function deletePublishedSiteFromDb(
  siteId: string,
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeSiteId = assertValidId(siteId);
  const path = `published_sites/${safeSiteId}`;
  try {
    await deleteDoc(doc(db, 'published_sites', safeSiteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveConversationTurnToDb(
  userId: string,
  message: {
    id: string;
    role: 'user' | 'robot';
    text: string;
    hasArtifact: boolean;
    artifactId?: string;
  },
): Promise<void> {
  if (!isVerifiedUser()) return;

  const safeUid = assertValidId(userId);
  const safeMsgId = assertValidId(message.id);
  const path = `users/${safeUid}/conversations`;

  const payload: Record<string, unknown> = {
    userId: safeUid,
    role: message.role,
    text: message.text.trim().slice(0, 8000) || '...',
    hasArtifact: Boolean(message.hasArtifact),
    createdAt: serverTimestamp(),
  };

  if (message.artifactId) {
    payload.artifactId = assertValidId(message.artifactId);
  }

  try {
    await setDoc(doc(db, path, safeMsgId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${safeMsgId}`);
  }
}

export async function saveWorkspaceArtifactToDb(
  userId: string,
  artifact: WorkspaceArtifact,
): Promise<void> {
  if (!isVerifiedUser()) return;

  const safeUid = assertValidId(userId);
  const safeArtifactId = assertValidId(artifact.id);
  const path = `users/${safeUid}/artifacts`;

  const payload: Record<string, unknown> = {
    userId: safeUid,
    title: artifact.title.trim().slice(0, 160) || 'Criação Holográfica',
    mode: artifact.mode,
    summary: artifact.summary.slice(0, 4000),
    links: sanitizeLinks(artifact.links),
    createdAt: serverTimestamp(),
  };

  if (
    typeof artifact.htmlContent === 'string' &&
    artifact.htmlContent.length > 0
  ) {
    payload.htmlContent = artifact.htmlContent.slice(0, 150000);
  }

  if (
    typeof artifact.codeOrTerminal === 'string' &&
    artifact.codeOrTerminal.length > 0
  ) {
    payload.codeOrTerminal = artifact.codeOrTerminal.slice(0, 50000);
  }

  try {
    await setDoc(doc(db, path, safeArtifactId), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${path}/${safeArtifactId}`,
    );
  }
}

export async function deleteWorkspaceArtifactFromDb(
  userId: string,
  artifactId: string,
): Promise<void> {
  if (!isVerifiedUser()) return;

  const safeUid = assertValidId(userId);
  const safeArtifactId = assertValidId(artifactId);
  const path = `users/${safeUid}/artifacts`;

  try {
    await deleteDoc(doc(db, path, safeArtifactId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${path}/${safeArtifactId}`,
    );
  }
}

// --- User Profile Registration & Bank Password Lock Hash ---

export async function hashBankPassword(
  password: string,
  existingSalt?: string,
): Promise<{ hash: string; salt: string }> {
  const saltBytes = new Uint8Array(12);
  if (!existingSalt) {
    window.crypto.getRandomValues(saltBytes);
  }
  const salt =
    existingSalt ||
    Array.from(saltBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  const encoded = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { hash, salt };
}

export async function verifyBankPassword(
  password: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  const { hash } = await hashBankPassword(password, salt);
  return hash === expectedHash;
}

export async function getUserProfileFromDb(
  userId: string,
): Promise<UserProfile | null> {
  if (!isVerifiedUser()) return null;
  const safeUid = assertValidId(userId);
  const path = `users/${safeUid}/profile/registration`;
  try {
    const snap = await getDoc(doc(db, `users/${safeUid}/profile`, 'registration'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const createdTs = data.createdAt as Timestamp | null | undefined;
    const updatedTs = data.updatedAt as Timestamp | null | undefined;
    return {
      userId: String(data.userId ?? safeUid),
      displayName: String(data.displayName ?? ''),
      email: String(data.email ?? ''),
      phone: typeof data.phone === 'string' ? data.phone : undefined,
      goal: typeof data.goal === 'string' ? data.goal : undefined,
      bankLockHash:
        typeof data.bankLockHash === 'string' ? data.bankLockHash : undefined,
      bankLockSalt:
        typeof data.bankLockSalt === 'string' ? data.bankLockSalt : undefined,
      createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
      updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfileToDb(
  userId: string,
  profile: {
    displayName: string;
    email: string;
    phone?: string;
    goal?: string;
    bankLockHash?: string;
    bankLockSalt?: string;
  },
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(userId);
  const ref = doc(db, `users/${safeUid}/profile`, 'registration');
  const path = `users/${safeUid}/profile/registration`;

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        displayName: profile.displayName.trim().slice(0, 120) || 'Usuário',
        updatedAt: serverTimestamp(),
      };
      if (typeof profile.phone === 'string') {
        updatePayload.phone = profile.phone.trim().slice(0, 40);
      }
      if (typeof profile.goal === 'string') {
        updatePayload.goal = profile.goal.trim().slice(0, 120);
      }
      if (typeof profile.bankLockHash === 'string') {
        updatePayload.bankLockHash = profile.bankLockHash.slice(0, 128);
      }
      if (typeof profile.bankLockSalt === 'string') {
        updatePayload.bankLockSalt = profile.bankLockSalt.slice(0, 64);
      }
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        userId: safeUid,
        displayName: profile.displayName.trim().slice(0, 120) || 'Usuário',
        email: profile.email.trim().slice(0, 180),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof profile.phone === 'string' && profile.phone.trim()) {
        createPayload.phone = profile.phone.trim().slice(0, 40);
      }
      if (typeof profile.goal === 'string' && profile.goal.trim()) {
        createPayload.goal = profile.goal.trim().slice(0, 120);
      }
      if (typeof profile.bankLockHash === 'string' && profile.bankLockHash) {
        createPayload.bankLockHash = profile.bankLockHash.slice(0, 128);
      }
      if (typeof profile.bankLockSalt === 'string' && profile.bankLockSalt) {
        createPayload.bankLockSalt = profile.bankLockSalt.slice(0, 64);
      }
      await setDoc(ref, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Auxiliary Robot Assistant Tasks ---

export function subscribeAssistantTasks(
  userId: string,
  onTasks: (tasks: AssistantTask[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isVerifiedUser()) return () => {};
  const safeUid = assertValidId(userId);
  const tasksPath = `users/${safeUid}/tasks`;
  const q = query(
    collection(db, tasksPath),
    orderBy('updatedAt', 'desc'),
    limit(60),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: AssistantTask[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdTs = data.createdAt as Timestamp | null | undefined;
        const updatedTs = data.updatedAt as Timestamp | null | undefined;
        return {
          id: d.id,
          userId: String(data.userId ?? safeUid),
          title: String(data.title ?? ''),
          category: (data.category as AssistantTaskCategory) ?? 'gerenciamento',
          status: (data.status as AssistantTaskStatus) ?? 'pendente',
          targetTab: String(data.targetTab ?? 'preview'),
          details: typeof data.details === 'string' ? data.details : undefined,
          createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
          updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
        };
      });
      onTasks(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, tasksPath);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );
}

export async function saveAssistantTaskToDb(
  userId: string,
  task: AssistantTask,
  isUpdate = false,
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(userId);
  const safeTaskId = assertValidId(task.id);
  const path = `users/${safeUid}/tasks/${safeTaskId}`;
  const ref = doc(db, `users/${safeUid}/tasks`, safeTaskId);

  try {
    if (isUpdate) {
      const updatePayload: Record<string, unknown> = {
        title: task.title.trim().slice(0, 180) || 'Tarefa',
        category: task.category,
        status: task.status,
        targetTab: task.targetTab.slice(0, 30) || 'preview',
        updatedAt: serverTimestamp(),
      };
      if (typeof task.details === 'string') {
        updatePayload.details = task.details.slice(0, 2000);
      }
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        userId: safeUid,
        title: task.title.trim().slice(0, 180) || 'Tarefa',
        category: task.category,
        status: task.status,
        targetTab: task.targetTab.slice(0, 30) || 'preview',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof task.details === 'string' && task.details.trim()) {
        createPayload.details = task.details.trim().slice(0, 2000);
      }
      await setDoc(ref, createPayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function deleteAssistantTaskFromDb(
  userId: string,
  taskId: string,
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(userId);
  const safeTaskId = assertValidId(taskId);
  const path = `users/${safeUid}/tasks/${safeTaskId}`;
  try {
    await deleteDoc(doc(db, `users/${safeUid}/tasks`, safeTaskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Server-Side Passcode Verification (Bank Lock & Raimundo Netto Admin) ---

export async function verifyPasscodeOnServer(
  scope: 'bank' | 'admin' | 'pwa_install',
  passcode: string,
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const res = await fetch('/api/access/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope, passcode }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error || 'Senha incorreta.',
    };
  }
  return { ok: true, token: data.token };
}

// --- Global Platform Config & Robot Settings (Controlled by Raimundo Netto) ---

export function subscribePlatformConfig(
  onConfig: (cfg: PlatformConfig) => void,
): () => void {
  if (!isVerifiedUser()) return () => {};
  const ref = doc(db, 'platform_config', 'global');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onConfig(DEFAULT_PLATFORM_CONFIG);
        return;
      }
      const data = snap.data();
      const ts = data.updatedAt as Timestamp | null | undefined;
      const palette: CosmicPaletteId =
        data.palette === 'cyan' ||
        data.palette === 'violet' ||
        data.palette === 'amber' ||
        data.palette === 'emerald'
          ? data.palette
          : 'cyan';
      const expression: ExpressionMode =
        data.expression === 'contemplation' ||
        data.expression === 'analysis' ||
        data.expression === 'pulse'
          ? data.expression
          : 'contemplation';
      onConfig({
        robotName: String(data.robotName || 'Jhon').slice(0, 60),
        robotPersonalityPrompt: String(data.robotPersonalityPrompt || '').slice(
          0,
          2000,
        ),
        palette,
        expression,
        universeSpeed: Number(data.universeSpeed) || 1.0,
        holoDensity: Number(data.holoDensity) || 1.0,
        autoOrbit: Boolean(data.autoOrbit),
        maxFreeSearches:
          !data.maxFreeSearches || Number(data.maxFreeSearches) === 10
            ? 50
            : Math.max(1, Number(data.maxFreeSearches)),
        adminWhatsapp: String(data.adminWhatsapp || '96 98115-3517').slice(0, 40),
        adminOwnerName: String(data.adminOwnerName || 'Raimundo Netto').slice(
          0,
          80,
        ),
        pixKey: String(data.pixKey || '330.048.558.44').slice(0, 80),
        pixBank: String(
          data.pixBank || 'Conta Caixa (Caixa Econômica Federal)',
        ).slice(0, 80),
        updatedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
      });
    },
    () => {
      // Non-blocking fallback
    },
  );
}

export async function savePlatformConfigToDb(
  cfg: PlatformConfig,
): Promise<void> {
  if (!isVerifiedUser() || !isOwnerAdminEmail(auth.currentUser?.email)) return;
  const ref = doc(db, 'platform_config', 'global');
  const path = 'platform_config/global';
  const payload = {
    robotName: cfg.robotName.trim().slice(0, 60) || 'Jhon',
    robotPersonalityPrompt: cfg.robotPersonalityPrompt.trim().slice(0, 2000),
    palette: cfg.palette,
    expression: cfg.expression,
    universeSpeed: Math.min(3, Math.max(0.2, Number(cfg.universeSpeed) || 1)),
    holoDensity: Math.min(2.5, Math.max(0.2, Number(cfg.holoDensity) || 1)),
    autoOrbit: Boolean(cfg.autoOrbit),
    maxFreeSearches: Math.max(1, Math.min(1000, Math.round(cfg.maxFreeSearches) || 50)),
    adminWhatsapp: cfg.adminWhatsapp.trim().slice(0, 40) || '96 98115-3517',
    adminOwnerName: cfg.adminOwnerName.trim().slice(0, 80) || 'Raimundo Netto',
    pixKey: cfg.pixKey.trim().slice(0, 80) || '330.048.558.44',
    pixBank:
      cfg.pixBank.trim().slice(0, 80) ||
      'Conta Caixa (Caixa Econômica Federal)',
    updatedBy: auth.currentUser?.uid || 'admin',
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Platform Users (Search Limit 50, Blocking, Package Unlock, Generated Codes) ---

function mapPlatformUser(id: string, data: Record<string, unknown>): PlatformUser {
  const createdTs = data.createdAt as Timestamp | null | undefined;
  const updatedTs = data.updatedAt as Timestamp | null | undefined;
  return {
    userId: String(data.userId ?? id),
    displayName: String(data.displayName ?? 'Usuário'),
    email: String(data.email ?? ''),
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    goal: typeof data.goal === 'string' ? data.goal : undefined,
    isBlocked: Boolean(data.isBlocked),
    searchCount: typeof data.searchCount === 'number' ? data.searchCount : 0,
    managementPackageUnlocked: Boolean(data.managementPackageUnlocked),
    accessCodeHash:
      typeof data.accessCodeHash === 'string' ? data.accessCodeHash : undefined,
    accessCodeSalt:
      typeof data.accessCodeSalt === 'string' ? data.accessCodeSalt : undefined,
    accessPaymentNote:
      typeof data.accessPaymentNote === 'string'
        ? data.accessPaymentNote
        : undefined,
    createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
    updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
  };
}

export async function ensurePlatformUserRecord(params: {
  userId: string;
  displayName: string;
  email: string;
  phone?: string;
  goal?: string;
}): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(params.userId);
  const ref = doc(db, 'platform_users', safeUid);
  const path = `platform_users/${safeUid}`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        userId: safeUid,
        displayName: params.displayName.trim().slice(0, 120) || 'Usuário',
        email: params.email.trim().slice(0, 180),
        isBlocked: false,
        searchCount: 0,
        managementPackageUnlocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.phone?.trim()) payload.phone = params.phone.trim().slice(0, 40);
      if (params.goal?.trim()) payload.goal = params.goal.trim().slice(0, 120);
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePlatformUser(
  userId: string,
  onPlatformUser: (pu: PlatformUser | null) => void,
): () => void {
  if (!isVerifiedUser()) return () => {};
  const safeUid = assertValidId(userId);
  return onSnapshot(
    doc(db, 'platform_users', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onPlatformUser(null);
        return;
      }
      onPlatformUser(mapPlatformUser(snap.id, snap.data()));
    },
    () => {},
  );
}

export async function incrementPlatformUserSearchCount(
  userId: string,
  nextCount: number,
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(userId);
  const path = `platform_users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'platform_users', safeUid), {
      searchCount: nextCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitUserPaymentRequest(
  userId: string,
  phone: string,
  paymentNote: string,
): Promise<void> {
  if (!isVerifiedUser()) return;
  const safeUid = assertValidId(userId);
  const path = `platform_users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'platform_users', safeUid), {
      phone: phone.trim().slice(0, 40),
      accessPaymentNote: paymentNote.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function activatePackageWithGeneratedCode(
  userId: string,
  codeInput: string,
  platformUser: PlatformUser,
): Promise<boolean> {
  if (!isVerifiedUser()) return false;
  if (!platformUser.accessCodeHash || !platformUser.accessCodeSalt) {
    return false;
  }
  const ok = await verifyBankPassword(
    codeInput.trim(),
    platformUser.accessCodeSalt,
    platformUser.accessCodeHash,
  );
  if (!ok) return false;

  const safeUid = assertValidId(userId);
  const path = `platform_users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'platform_users', safeUid), {
      managementPackageUnlocked: true,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Admin Master (Raimundo Netto) Collection Subscriptions & Actions ---

export function subscribeAllPlatformUsersAdmin(
  onUsers: (users: PlatformUser[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isVerifiedUser() || !isOwnerAdminEmail(auth.currentUser?.email)) {
    return () => {};
  }
  const path = 'platform_users';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      onUsers(snapshot.docs.map((d) => mapPlatformUser(d.id, d.data())));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );
}

export function subscribeAllPublishedSitesAdmin(
  onSites: (sites: PublishedSite[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isVerifiedUser() || !isOwnerAdminEmail(auth.currentUser?.email)) {
    return () => {};
  }
  const path = 'published_sites';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => {
          const data = d.data();
          const createdTs = data.createdAt as Timestamp | null | undefined;
          const updatedTs = data.updatedAt as Timestamp | null | undefined;
          const cfg = (data.adminConfig ?? {}) as Partial<AdminConfig>;
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? ''),
            title: String(data.title ?? 'Site Gerado'),
            category: String(data.category ?? 'Sistema'),
            htmlContent: String(data.htmlContent ?? ''),
            adminConfig: sanitizeAdminConfig({
              businessName: cfg.businessName ?? 'Minha Empresa',
              headline: cfg.headline ?? String(data.title ?? 'Sistema'),
              subheadline: cfg.subheadline ?? '',
              primaryColor: cfg.primaryColor ?? '#38bdf8',
              contactInfo: cfg.contactInfo ?? '',
              footerText: cfg.footerText ?? '',
              modules: Array.isArray(cfg.modules) ? cfg.modules : [],
            }),
            isPublished: Boolean(data.isPublished),
            createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
            updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onSites(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );
}

export async function adminUpdatePlatformUser(
  targetUserId: string,
  patch: Partial<{
    isBlocked: boolean;
    managementPackageUnlocked: boolean;
    searchCount: number;
    accessCodeHash: string;
    accessCodeSalt: string;
  }>,
): Promise<void> {
  if (!isVerifiedUser() || !isOwnerAdminEmail(auth.currentUser?.email)) return;
  const safeUid = assertValidId(targetUserId);
  const path = `platform_users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'platform_users', safeUid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function generateAccessCodePlaintext(): string {
  const bytes = new Uint8Array(4);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `JHON-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

