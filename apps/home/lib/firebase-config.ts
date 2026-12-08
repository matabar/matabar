// Public client configuration for the Firebase JS SDK on the sign-in page. None
// of it is secret: the API key `home-web` is restricted to the Identity
// Toolkit and Secure Token APIs and to https://matabar.online/* (managed in
// infra/modules/gcp/identity-platform). authDomain is our own domain: the
// SDK's sign-in helper (/__/auth/*) is proxied to Firebase by next.config.ts,
// so Google shows matabar.online and no third-party storage is needed. appId is
// the Firebase web app `home` that App Check attests (#378).
export const firebaseConfig = {
  apiKey: 'AIzaSyA8hDpTbKLU4Y287b7EsMqh9IpRQcq31T0',
  authDomain: 'matabar.online',
  projectId: 'matabar-online-prod',
  appId: '1:482460546203:web:abd18e5423288c6dac823e',
} as const;

// The site key of the reCAPTCHA Enterprise key `home-web`, which App Check
// uses on the sign-in page (#379). Public: every browser receives it, and the
// key allows only matabar.online.
export const recaptchaSiteKey = '6LfewkEuAAAAADAP2fX7B7Bbw9lf7qtEggDXph5u';
