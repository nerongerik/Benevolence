const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const RESOURCE = '@drawable/notifications_icon';
const SOURCE_ROOT = 'assets/notifications';
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

module.exports = function withNotificationIcons(config) {
  config = withAndroidManifest(config, value => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(value.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, 'com.google.firebase.messaging.default_notification_icon', RESOURCE, 'resource');
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, 'expo.modules.notifications.default_notification_icon', RESOURCE, 'resource');
    return value;
  });

  return withDangerousMod(config, ['android', async value => {
    for (const density of densities) {
      const source = path.join(value.modRequest.projectRoot, SOURCE_ROOT, `drawable-${density}`, 'notifications_icon.png');
      const destination = path.join(value.modRequest.platformProjectRoot, 'app/src/main/res', `drawable-${density}`, 'notifications_icon.png');
      await fs.promises.mkdir(path.dirname(destination), { recursive: true });
      await fs.promises.copyFile(source, destination);
    }
    return value;
  }]);
};
