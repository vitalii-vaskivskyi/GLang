import * as SecureStore from "expo-secure-store";
import { authOrigin, config, tokenOrigin } from "./vocabularyConfig";
import { fetchWithTimeout } from "./vocabulary";
import { deleteGlangAccount } from "./account-deletion";

export type Account = { uid: string; email: string; provider: "google" | "test" };
type Session = Account & { idToken: string; refreshToken: string; expiresAt: number };
type AuthResponse = { localId: string; email?: string; idToken: string; refreshToken: string; expiresIn: string };
type TokenResponse = { user_id: string; id_token: string; refresh_token: string; expires_in: string };

export class FirebaseAuth {
  private session: Session | null = null;
  private refresh: Promise<Session> | null = null;
  private storageKey = "vocabulary-auth-" + config.projectId + (config.emulators ? "." + encodeURIComponent(authOrigin).replace(/%/g, "_") : "");
  private epoch = 0;
  private storageQueue: Promise<void> = Promise.resolve();

  constructor(private readonly onAccount: (account: Account | null) => void) {}

  async restore() {
    const saved = await SecureStore.getItemAsync(this.storageKey);
    if (!saved) return;
    const session: Session = JSON.parse(saved);
    if (session?.uid && session.idToken && session.refreshToken) {
      this.session = session;
      this.onAccount({ uid: session.uid, email: session.email, provider: session.provider });
    }
  }

  async signInWithGoogle(idToken: string) {
    await this.signIn("google", "accounts:signInWithIdp", {
      requestUri: "http://localhost",
      postBody: new URLSearchParams({ id_token: idToken, providerId: "google.com" }).toString(),
      returnSecureToken: true,
    });
  }

  async signInLocally(email: string, password: string, create: boolean) {
    if (!config.emulators) throw new Error("Test accounts require the Firebase emulators.");
    await this.signIn("test", create ? "accounts:signUp" : "accounts:signInWithPassword", {
      email: email.trim(), password, returnSecureToken: true,
    });
  }

  async signOut() {
    this.epoch++;
    const previous = this.session;
    this.session = null;
    this.refresh = null;
    try {
      await this.persist(() => SecureStore.deleteItemAsync(this.storageKey));
      this.onAccount(null);
    } catch (error) {
      this.session = previous;
      throw error;
    }
  }

  async deleteAccount(uid: string) {
    const epoch = this.epoch;
    const session = await this.token();
    this.checkEpoch(epoch);
    if (session.uid !== uid) throw new Error("The signed-in account changed. Open the account deletion dialog again.");
    await deleteGlangAccount(uid, session.idToken);

    // Do not restore a deleted session if secure storage cleanup fails.
    if (this.epoch !== epoch) return;
    this.epoch++;
    this.session = null;
    this.refresh = null;
    this.onAccount(null);
    await this.persist(() => SecureStore.deleteItemAsync(this.storageKey));
  }

  async authorize<T>(request: (token: string, uid: string) => Promise<T>) {
    const epoch = this.epoch;
    const session = await this.token();
    this.checkEpoch(epoch);
    try {
      const result = await request(session.idToken, session.uid);
      this.checkEpoch(epoch);
      return result;
    } catch (error) {
      this.checkEpoch(epoch);
      if (!(error instanceof FirebaseError) || error.status !== 401) throw error;
      const refreshed = this.session?.idToken === session.idToken ? await this.token(true) : await this.token();
      this.checkEpoch(epoch);
      const result = await request(refreshed.idToken, refreshed.uid);
      this.checkEpoch(epoch);
      return result;
    }
  }

  private persist(write: () => Promise<void>) {
    const operation = this.storageQueue.then(write);
    this.storageQueue = operation.catch(() => undefined);
    return operation;
  }

  private checkEpoch(epoch: number) {
    if (epoch !== this.epoch) throw new Error("Your Firebase account changed. Please try again.");
  }

  private async signIn(provider: Account["provider"], method: string, body: object) {
    const epoch = ++this.epoch;
    const data = await firebaseRequest<AuthResponse>(`${authOrigin}/v1/${method}?key=${encodeURIComponent(config.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const session = {
      uid: data.localId,
      email: data.email || "",
      provider,
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + Number(data.expiresIn || 3600) * 1000,
    };
    this.checkEpoch(epoch);
    await this.persist(() => SecureStore.setItemAsync(this.storageKey, JSON.stringify(session)));
    this.checkEpoch(epoch);
    this.session = session;
    this.onAccount({ uid: session.uid, email: session.email, provider });
  }

  private async token(force = false) {
    if (!this.session) throw new Error("Sign in to access your vocabulary.");
    if (!force && this.session.expiresAt > Date.now() + 60000) return this.session;
    if (this.refresh) return this.refresh;

    const session = this.session;
    const epoch = this.epoch;
    const refresh = (async () => {
      let data: TokenResponse;
      try {
        data = await firebaseRequest<TokenResponse>(`${tokenOrigin}/v1/token?key=${encodeURIComponent(config.apiKey)}`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: session.refreshToken }).toString(),
        });
      } catch (error) {
        this.checkEpoch(epoch);
        if (error instanceof FirebaseError && [400, 401].includes(error.status)) await this.signOut();
        throw error;
      }
      this.checkEpoch(epoch);
      const refreshed = {
        ...session,
        idToken: data.id_token,
        refreshToken: data.refresh_token,
        expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
      };
      await this.persist(() => SecureStore.setItemAsync(this.storageKey, JSON.stringify(refreshed)));
      this.checkEpoch(epoch);
      this.session = refreshed;
      return refreshed;
    })();
    this.refresh = refresh;
    try {
      return await refresh;
    } finally {
      if (this.refresh === refresh) this.refresh = null;
    }
  }
}

export class FirebaseError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

export async function firebaseRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetchWithTimeout(url, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FirebaseError(response.status, data?.error?.status || "", data?.error?.message || `Firebase returned ${response.status}.`);
  }
  return data as T;
}
