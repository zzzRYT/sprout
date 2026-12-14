import { d1Database, r2Storage } from '@hot-updater/cloudflare';
import { expo } from '@hot-updater/expo';
import { defineConfig } from 'hot-updater';
import { apiKeys } from 'hot-updater/plugins';
import { existsSync } from 'node:fs';

// Cloudflare ids and credentials come from the untracked .env.hotupdater, the client key from .env.local (docs/ota.md).
// Native builds load this file only for updateStrategy, so it must load without them.
for (const file of ['.env.hotupdater', '.env.local']) {
  if (existsSync(file)) process.loadEnvFile(file);
}
const env = process.env;

// options is null for commands without a platform (native builds, fingerprint, promote) and { platform, channel } for deploy.
export default defineConfig((options) => {
  // A bundle inlines EXPO_PUBLIC_* values; one built without the client key would stop later updates on that device.
  if (options?.platform) {
    const required = [
      'EXPO_PUBLIC_HOT_UPDATER_API_KEY',
      'HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID',
      'HOT_UPDATER_CLOUDFLARE_R2_BUCKET_NAME',
      'HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID',
      'HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY',
      'HOT_UPDATER_CLOUDFLARE_D1_DATABASE_ID',
      'HOT_UPDATER_CLOUDFLARE_API_TOKEN',
    ];
    const missing = required.filter((name) => !env[name]);
    if (missing.length) {
      throw new Error(`${missing.join(', ')} must be set (.env.hotupdater, .env.local) to deploy an OTA bundle`);
    }
  }
  return {
    build: expo(),
    storage: r2Storage({
      bucketName: env.HOT_UPDATER_CLOUDFLARE_R2_BUCKET_NAME!,
      accountId: env.HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID!,
      credentials: {
        accessKeyId: env.HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID!,
        secretAccessKey: env.HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY!,
      },
    }),
    database: d1Database({
      databaseId: env.HOT_UPDATER_CLOUDFLARE_D1_DATABASE_ID!,
      accountId: env.HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID!,
      cloudflareApiToken: env.HOT_UPDATER_CLOUDFLARE_API_TOKEN!,
    }),
    // The deployed Worker must list the same plugins (docs/ota.md).
    plugins: [apiKeys()],
    updateStrategy: 'fingerprint',
  };
});
