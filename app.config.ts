import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// The real Firebase config (sprout-fa207) is untracked because the repo is public: EAS injects it as the file
// variable GOOGLE_SERVICES_PLIST, local builds read firebase/GoogleService-Info.plist, and a fresh checkout
// falls back to the placeholder, which links but sends nothing.
const localPlist = './firebase/GoogleService-Info.plist';
const googleServicesFile =
  process.env.GOOGLE_SERVICES_PLIST ??
  (existsSync(localPlist) ? localPlist : './firebase/GoogleService-Info.placeholder.plist');

// Hot Updater's native default channel (docs/ota.md): a bundle reaches only builds on its channel and fingerprint.
const otaChannel = process.env.HOT_UPDATER_CHANNEL || 'production';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ios: { ...config.ios, googleServicesFile },
  plugins: [...(config.plugins ?? []), ['@hot-updater/expo', { channel: otaChannel }]],
});
