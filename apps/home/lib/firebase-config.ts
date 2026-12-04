// Public client configuration for the Firebase JS SDK on the sign-in page. None
// of it is secret: the API key `home-web` is restricted to the Identity
// Toolkit and Secure Token APIs and to https://matabar.online/* (managed in
// infra/modules/gcp/identity-platform). authDomain is our own domain: the
// SDK's sign-in helper (/__/auth/*) is proxied to Firebase by next.config.ts,
// so Google shows matabar.online and no third-party storage is needed.
export const firebaseConfig = {
  apiKey: 'AIzaSyA8hDpTbKLU4Y287b7EsMqh9IpRQcq31T0',
  authDomain: 'matabar.online',
  projectId: 'matabar-online-prod',
} as const;
