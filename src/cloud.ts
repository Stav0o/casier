import { deleteApp, initializeApp } from 'firebase/app';
import { EmailAuthProvider, browserLocalPersistence, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { clearIndexedDbPersistence, collection, connectFirestoreEmulator, doc, getDocsFromServer, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, terminate, waitForPendingWrites, writeBatch } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config';
import { diff, nothingKnown, receive, receiveHome, remember, type Op } from './sync';
import type { Cellar } from './types';

const emulator = import.meta.env.VITE_EMULATOR === '1';
const fb = initializeApp(emulator ? { apiKey: 'demo', projectId: 'demo-casier', appId: 'demo' } : firebaseConfig);
const auth = initializeAuth(fb, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
auth.languageCode = 'fr';
if (emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8089); }

export type { User };
export const currentUser = () => new Promise<User | null>(r => { const off = onAuthStateChanged(auth, u => { off(); r(u); }); });

const MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
  'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
  'auth/weak-password': 'Choisissez un mot de passe d’au moins 8 caractères.',
  'auth/password-does-not-meet-requirements': 'Ce mot de passe est trop simple. Choisissez-en un plus long.',
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.', 'auth/wrong-password': 'E-mail ou mot de passe incorrect.', 'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
  'auth/too-many-requests': 'Trop d’essais. Patientez quelques minutes, puis réessayez.',
  'auth/network-request-failed': 'Pas de connexion à Internet. Réessayez une fois en ligne.',
  'auth/user-disabled': 'Ce compte est désactivé.',
};
export const explain = (e: unknown) => MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'L’opération a échoué. Réessayez dans un instant.';

export const signIn = async (email: string, password: string) => (await signInWithEmailAndPassword(auth, email, password)).user;
export async function signUp(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  void sendEmailVerification(user).catch(() => {}); return user;
}
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);

export type SyncState = 'chargement' | 'ok' | 'attente' | 'hors-ligne';
export interface Session { save(): void; state(): SyncState; stop(): void }

/** Relie la cave en mémoire au compte. `onChange` n'est appelé que si un autre appareil a modifié quelque chose. */
export function connect(uid: string, cellar: () => Cellar, on: { ready(): void; change(): void; state(): void; error(m: string): void }): Session {
  const known = nothingKnown(), home = doc(db, 'users', uid);
  const meta = { home: { pending: false, cache: true }, wines: { pending: false, cache: true }, opened: { pending: false, cache: true } };
  const got = { home: false, wines: false, opened: false }; let isReady = false;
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
  const settle = (k: keyof typeof meta, m: { hasPendingWrites: boolean; fromCache: boolean }, changed: boolean, usable = true) => {
    meta[k] = { pending: m.hasPendingWrites, cache: m.fromCache }; if (usable) got[k] = true;
    if (!isReady && got.home && got.wines && got.opened) { isReady = true; if (!known.home) save(); on.ready(); } else if (isReady && changed) on.change();
    on.state();
  };
  const opt = { includeMetadataChanges: true };
  const offs = [
    // Compte absent du cache : attendre le serveur, sinon une cave vide pourrait remplacer la vraie.
    onSnapshot(home, opt, s => settle('home', s.metadata, s.exists() && receiveHome(known, cellar(), s.data()), s.exists() || !s.metadata.fromCache), fail),
    ...(['wines', 'opened'] as const).map(c => onSnapshot(collection(home, c), opt, s => settle(c, s.metadata, receive(known, cellar(), c, s.docs.map(d => d.data())), true), fail)),
  ];
  const all = () => Object.values(meta);
  return { save, stop: () => offs.forEach(f => f()), state: () => (!isReady ? 'chargement' : all().some(m => m.pending) ? 'attente' : all().some(m => m.cache) ? 'hors-ligne' : 'ok') };
}

const forget = async () => { await terminate(db); await clearIndexedDbPersistence(db).catch(() => {}); await deleteApp(fb).catch(() => {}); };
export const allSent = () => Promise.race([waitForPendingWrites(db).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 4000))]);
/** Déconnexion : la copie locale de la cave est effacée de l'appareil. */
export async function logOut() { await signOut(auth); await forget(); }
export async function removeAccount(password: string) {
  const u = auth.currentUser!; await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, password));
  const home = doc(db, 'users', u.uid), refs = [];
  for (const c of ['wines', 'opened']) refs.push(...(await getDocsFromServer(collection(home, c))).docs.map(d => d.ref));
  refs.push(home);
  for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
  await deleteUser(u); await forget();
}
