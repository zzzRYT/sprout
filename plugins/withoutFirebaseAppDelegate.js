const { IOSConfig, withDangerousMod } = require('@expo/config-plugins');
const { removeGeneratedContents } = require('@expo/config-plugins/build/utils/generateCode');
const fs = require('fs');

// Listed before @react-native-firebase/app in app.json: its AppDelegate edit runs first and this removes it again.
const FIREBASE_CONFIGURE_TAG = '@react-native-firebase/app-didFinishLaunchingWithOptions';

module.exports = (config) =>
  withDangerousMod(config, [
    'ios',
    async (config) => {
      const { path } = IOSConfig.Paths.getAppDelegate(config.modRequest.projectRoot);
      const contents = await fs.promises.readFile(path, 'utf8');
      const unconfigured = removeGeneratedContents(contents, FIREBASE_CONFIGURE_TAG) ?? contents;
      if (/FirebaseApp\.configure\(\)|\[FIRApp configure\]/.test(unconfigured)) {
        throw new Error('FirebaseApp.configure() is still injected into AppDelegate; update withoutFirebaseAppDelegate');
      }
      await fs.promises.writeFile(path, unconfigured.replace(/^import FirebaseCore\r?\n/m, ''));
      return config;
    },
  ]);
