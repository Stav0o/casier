import { deleteApp, initializeApp } from 'firebase/app';
import { EmailAuthProvider, browserLocalPersistence, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { clearIndexedDbPersistence, collection, connectFirestoreEmulator, doc, getDocsFromServer, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, setDoc, terminate, waitForPendingWrites, writeBatch } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config';
import { diff, nothingKnown, receive, receiveHome, remember, type Op } from './sync';
import type { AiSettings } from './store';
import type { Cellar } from './types';

const emulator = import.meta.env.VITE_EMULATOR === '1';
const fb = initializeApp(emulator ? { apiKey: 'demo', projectId: 'demo-casier', appId: 'demo' } : firebaseConfig);
const auth = initializeAuth(fb, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
auth.languageCode = 'fr';
if (emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8089); }

export type { User };
/** Contient l'identifiant du compte quitté tant que ses données ne sont pas toutes effacées de l'appareil. */
const WIPE = 'casier-effacement';
/** Compte à qui appartient la copie locale. Sert encore quand sa session a été révoquée. */
const OWNER = 'casier-compte';
let leaving = false, cleanup: (uid: string) => Promise<void> = async () => {};
/** Efface la copie locale de Firestore. Échoue tant qu'un autre onglet l'utilise : on réessaie, puis on le signale. */
async function wipe(tries: number) {
  const uid = localStorage.getItem(WIPE) || localStorage.getItem(OWNER) || ''; localStorage.setItem(WIPE, uid);
  for (let i = 0; i < tries; i++) {
    try { await clearIndexedDbPersistence(db); if (uid) await cleanup(uid); localStorage.removeItem(OWNER); localStorage.removeItem(WIPE); return true; } catch { await new Promise(r => setTimeout(r, 500)); }
  }
  return false;
}
/** Au démarrage, avant tout usage de Firestore : termine un effacement interrompu. Sans compte connecté, aucune cave ne doit rester. `clear` retire les autres données d'un compte. */
export async function start(clear: (uid: string) => Promise<void>): Promise<{ user: User | null; clean: boolean }> {
  cleanup = clear; await auth.authStateReady();
  const user = auth.currentUser, owner = localStorage.getItem(OWNER);
  const clean = user && localStorage.getItem(WIPE) === null && (!owner || owner === user.uid) ? true : await wipe(4);
  if (user && clean) localStorage.setItem(OWNER, user.uid);
  return { user, clean };
}
/** Jamais de nouvelle connexion par-dessus un compte actif, ni par-dessus la copie locale d'un autre compte. */
async function mustBeClean() {
  await auth.authStateReady(); if (auth.currentUser) throw { code: 'casier/deja-connecte' };
  if ((localStorage.getItem(WIPE) !== null || localStorage.getItem(OWNER) !== null) && !(await wipe(4))) throw { code: 'casier/pas-efface' };
}
/** Prévient si le compte n'est plus connecté : déconnexion dans un autre onglet, session révoquée, compte supprimé. L'effacement est noté tout de suite, pour être repris au démarrage. */
export const watch = (uid: string, gone: () => void) => onAuthStateChanged(auth, u => {
  if (leaving || u?.uid === uid) return;
  if (localStorage.getItem(WIPE) === null) localStorage.setItem(WIPE, uid);
  gone();
});

const MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
  'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
  'auth/weak-password': 'Choisissez un mot de passe d’au moins 8 caractères.',
  'auth/password-does-not-meet-requirements': 'Ce mot de passe est trop simple. Choisissez-en un plus long.',
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.', 'auth/wrong-password': 'E-mail ou mot de passe incorrect.', 'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
  'auth/too-many-requests': 'Trop d’essais. Patientez quelques minutes, puis réessayez.',
  'auth/network-request-failed': 'Pas de connexion à Internet. Réessayez une fois en ligne.',
  'casier/pas-efface': 'La cave du compte précédent n’est pas encore effacée. Fermez les autres onglets de Casier, puis réessayez.',
  'casier/deja-connecte': 'Un compte est déjà connecté sur cet appareil. Fermez puis rouvrez Casier pour le retrouver.',
  'auth/user-disabled': 'Ce compte est désactivé.',
};
export const explain = (e: unknown) => MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'L’opération a échoué. Réessayez dans un instant.';

const own = (u: User) => { localStorage.setItem(OWNER, u.uid); return u; };
export async function signIn(email: string, password: string) { await mustBeClean(); return own((await signInWithEmailAndPassword(auth, email, password)).user); }
export async function signUp(email: string, password: string) {
  await mustBeClean(); const { user } = await createUserWithEmailAndPassword(auth, email, password);
  own(user); void sendEmailVerification(user).catch(() => {}); return user;
}
/** Renvoie l'e-mail de vérification du compte connecté. */
export const sendCheck = () => sendEmailVerification(auth.currentUser!);
/** Demande au serveur si le lien reçu par e-mail a été ouvert, y compris sur un autre appareil. */
export async function checked() { const u = auth.currentUser; if (u && !u.emailVerified) await u.reload(); return !!u?.emailVerified; }
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);

export type SyncState = 'chargement' | 'ok' | 'attente' | 'hors-ligne';
export interface Session { save(): void; saveAi(a: AiSettings): void; state(): SyncState; stop(): void }

/** Relie la cave en mémoire au compte. `change` n'est appelé que si un autre appareil a modifié quelque chose. `ai` reçoit la clé du compte, ou `null` une seule fois si le compte n'en a jamais eu. */
export function connect(uid: string, cellar: () => Cellar, on: { ready(): void; ai(a: AiSettings | null): void; change(): void; state(): void; error(m: string): void }): Session {
  const known = nothingKnown(), home = doc(db, 'users', uid), aiDoc = doc(home, 'private', 'ai');
  const meta = { home: { pending: false, cache: true }, wines: { pending: false, cache: true }, opened: { pending: false, cache: true } };
  const got = { home: false, wines: false, opened: false, ai: false }; let asked = false; let isReady = false;
  const fail = (e: { code?: string }) => on.error(e.code === 'permission-denied' ? 'Votre compte n’a pas pu enregistrer cette modification.' : e.code === 'resource-exhausted' ? 'Le quota gratuit du jour est atteint. Vos changements partiront plus tard.' : 'La synchronisation a échoué. Vérifiez votre connexion.');
  const write = (ops: Op[]) => {
    remember(known, ops);
    for (let i = 0; i < ops.length; i += 100) {
      const b = writeBatch(db);
      for (const o of ops.slice(i, i + 100)) { const ref = o.col === 'home' ? home : doc(home, o.col, o.id); if (o.data) b.set(ref, o.data); else b.delete(ref); }
      b.commit().catch(fail); // Hors ligne, la promesse attend le réseau : on ne bloque jamais l'écran dessus.
    }
  };
  const save = () => { if (isReady) write(diff(known, cellar())); };
  const open = () => { if (isReady || !Object.values(got).every(Boolean)) return false; isReady = true; if (!known.home) save(); on.ready(); return true; };
  const settle = (k: keyof typeof meta, m: { hasPendingWrites: boolean; fromCache: boolean }, changed: boolean, usable = true) => {
    meta[k] = { pending: m.hasPendingWrites, cache: m.fromCache }; if (usable) got[k] = true;
    if (!open() && isReady && changed) on.change();
    on.state();
  };
  const opt = { includeMetadataChanges: true };
  const offs = [
    // Compte absent du cache : attendre le serveur, sinon une cave vide pourrait remplacer la vraie.
    onSnapshot(home, opt, s => settle('home', s.metadata, s.exists() && receiveHome(known, cellar(), s.data()), s.exists() || !s.metadata.fromCache), fail),
    ...(['wines', 'opened'] as const).map(c => onSnapshot(collection(home, c), opt, s => settle(c, s.metadata, receive(known, cellar(), c, s.docs.map(d => d.data())), true), fail)),
  ];
  // Une clé effacée reste une fiche vide : elle ne doit pas revenir depuis un autre appareil.
  offs.push(onSnapshot(aiDoc, opt, s => {
    const d = s.data(), server = !s.metadata.fromCache;
    if (d && typeof d.key === 'string' && typeof d.model === 'string') on.ai({ key: d.key, model: d.model }); else if (server && !asked) on.ai(null);
    asked ||= server; got.ai = true; if (open()) on.state();
  }, () => { got.ai = true; if (open()) on.state(); }));
  const all = () => Object.values(meta);
  return { save, saveAi: a => { setDoc(aiDoc, { key: a.key, model: a.model }).catch(fail); }, stop: () => offs.forEach(f => f()), state: () => (!isReady ? 'chargement' : all().some(m => m.pending) ? 'attente' : all().some(m => m.cache) ? 'hors-ligne' : 'ok') };
}

const forget = async () => { await terminate(db); const ok = await wipe(8); await deleteApp(fb).catch(() => {}); return ok; };
export const allSent = () => Promise.race([waitForPendingWrites(db).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 4000))]);
/** Vrai seulement si le serveur possède bien tous ces vins. */
export async function received(uid: string, ids: string[]) {
  await waitForPendingWrites(db); const have = new Set((await getDocsFromServer(collection(db, 'users', uid, 'wines'))).docs.map(d => d.id));
  return ids.every(i => have.has(i));
}
/** Déconnexion : la copie locale de la cave est effacée. Renvoie faux si elle n'a pas pu l'être tout de suite. */
export async function logOut() {
  leaving = true; localStorage.setItem(WIPE, auth.currentUser?.uid ?? '');
  try { await signOut(auth); } catch (e) { leaving = false; localStorage.removeItem(WIPE); throw e; }
  return forget();
}
export async function removeAccount(password: string) {
  const u = auth.currentUser!; await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, password));
  const home = doc(db, 'users', u.uid), refs = [];
  for (const c of ['wines', 'opened']) refs.push(...(await getDocsFromServer(collection(home, c))).docs.map(d => d.ref));
  refs.push(doc(home, 'private', 'ai'), home);
  for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
  leaving = true; localStorage.setItem(WIPE, u.uid);
  try { await deleteUser(u); } catch (e) { leaving = false; localStorage.removeItem(WIPE); throw e; }
  return forget();
}
