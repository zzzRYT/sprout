import { HotUpdater } from '@hot-updater/react-native';

/** The Cloudflare Worker that serves Sprout's OTA updates (docs/ota.md). */
export const OTA_SERVER_URL = 'https://sprout-hot-updater.jinjinstar3.workers.dev';
type Updater = Pick<ReturnType<typeof HotUpdater.init>, 'checkForUpdate' | 'reload'>;

// Inlined at build time from the untracked .env.local (or the EAS environment). Builds without it, tests and
// Metro-served Debug builds never check. No Insights plugin: nothing leaves the device before analytics consent.
const apiKey = __DEV__ ? undefined : process.env.EXPO_PUBLIC_HOT_UPDATER_API_KEY;
/** Created once at module scope, as Hot Updater requires; init verifies the launched bundle but never checks by itself. */
export const hotUpdater: Updater = HotUpdater.init({
  baseURL: OTA_SERVER_URL,
  ...(apiKey ? { requestHeaders: { 'x-api-key': apiKey } } : {}),
});

/**
 * One check per cold start and a background download; the new bundle runs from the next launch. Only a bundle
 * deployed with --force-update reloads at once. A failed check keeps the running bundle.
 */
export async function checkForOtaUpdate(updater: Updater | null = apiKey ? hotUpdater : null) {
  if (!updater) return;
  try {
    const update = await updater.checkForUpdate({ updateStrategy: 'fingerprint' });
    if (!update) return;
    const staged = await update.updateBundle();
    if (staged && update.shouldForceUpdate) await updater.reload();
  } catch {
    /* Nothing to show: the app keeps working on the bundle it has. */
  }
}
