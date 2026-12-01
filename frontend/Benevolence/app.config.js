module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    websiteOrigin: process.env.EXPO_PUBLIC_SITE_ORIGIN || 'https://www.dobrotoljublje.com',
    webIndexing: process.env.EXPO_PUBLIC_WEB_INDEXING === 'public' ? 'public' : 'noindex',
  },
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON || './google-services.json',
  },
});
