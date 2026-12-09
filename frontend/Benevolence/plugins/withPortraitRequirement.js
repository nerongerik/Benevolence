const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = config => withAndroidManifest(config, value => {
  const features = value.modResults.manifest['uses-feature'] || [];
  if (!features.some(feature => feature.$['android:name'] === 'android.hardware.screen.portrait')) {
    features.push({ $: { 'android:name': 'android.hardware.screen.portrait', 'android:required': 'true' } });
  }
  value.modResults.manifest['uses-feature'] = features;
  return value;
});
