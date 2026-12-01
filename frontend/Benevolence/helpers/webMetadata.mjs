export const WEBSITE_ORIGIN = (process.env.EXPO_PUBLIC_SITE_ORIGIN || 'https://www.dobrotoljublje.com').replace(/\/$/, '');
export const PUBLIC_WEB_INDEXING = process.env.EXPO_PUBLIC_WEB_INDEXING === 'public';

const pages = {
  '/': {
    en: { title: 'Benevolence', description: 'An open-source, ad-free collection of daily wisdom, available at no charge.' },
    sr: { title: 'Добротољубље', description: 'Бесплатна збирка свакодневних мудрости отвореног кода, без реклама.' },
  },
  '/contact': {
    en: { title: 'Contact — Benevolence', description: 'Contact the Benevolence volunteers with feedback, support questions, or proposals.' },
    sr: { title: 'Контакт — Добротољубље', description: 'Пишите добровољцима Добротољубља поводом утисака, подршке или предлога.' },
  },
  '/privacy': {
    en: { title: 'Privacy — Benevolence', description: 'Learn what data Benevolence uses and how your privacy is protected.' },
    sr: { title: 'Приватност — Добротољубље', description: 'Сазнајте које податке Добротољубље користи и како штити вашу приватност.' },
  },
  '/login': {
    en: { title: 'Sign In — Benevolence', description: 'Sign in to the Benevolence editorial dashboard.' },
    sr: { title: 'Пријава — Добротољубље', description: 'Пријавите се на уредничку таблу Добротољубља.' },
  },
  '/dashboard': {
    en: { title: 'Dashboard — Benevolence', description: 'Benevolence editorial dashboard.' },
    sr: { title: 'Уредничка табла — Добротољубље', description: 'Уредничка табла Добротољубља.' },
  },
  '/onboarding': {
    en: { title: 'Android onboarding — Benevolence', description: 'Benevolence Android onboarding is not available on the web.' },
    sr: { title: 'Андроид увод — Добротољубље', description: 'Андроид увод Добротољубља није доступан на вебу.' },
  },
  '/preferences': {
    en: { title: 'Android preferences — Benevolence', description: 'Benevolence Android preferences are not available on the web.' },
    sr: { title: 'Андроид подешавања — Добротољубље', description: 'Андроид подешавања Добротољубља нису доступна на вебу.' },
  },
  '/submissions': {
    en: { title: 'Android contributions — Benevolence', description: 'Benevolence Android contributions are not available on the web.' },
    sr: { title: 'Андроид доприноси — Добротољубље', description: 'Андроид доприноси Добротољубља нису доступни на вебу.' },
  },
  '/wisdom': {
    en: { title: 'Android wisdom — Benevolence', description: 'The Benevolence wisdom reader is available in the Android app.' },
    sr: { title: 'Андроид мудрост — Добротољубље', description: 'Читач мудрости Добротољубља доступан је у Андроид апликацији.' },
  },
  '/settings': {
    en: { title: 'Preferences — Benevolence', description: 'Compatibility redirect to Benevolence preferences.' },
    sr: { title: 'Подешавања — Добротољубље', description: 'Путања преусмерава на подешавања Добротољубља.' },
  },
  '/contributing': {
    en: { title: 'Contributions — Benevolence', description: 'Compatibility redirect to Benevolence contributions.' },
    sr: { title: 'Доприноси — Добротољубље', description: 'Путања преусмерава на доприносе Добротољубља.' },
  },
};

const crawlablePaths = new Set(['/', '/contact', '/privacy', '/login']);
const notFound = {
  en: { title: 'Page not found — Benevolence', description: 'The requested Benevolence page could not be found.' },
  sr: { title: 'Страница није пронађена — Добротољубље', description: 'Тражена страница Добротољубља није пронађена.' },
};

export const webPageMetadata = (pathname, language = 'en') => {
  const page = pages[pathname] || notFound;
  const localized = page[language] || page.en;
  const privatePage = !crawlablePaths.has(pathname);
  const indexable = PUBLIC_WEB_INDEXING && !privatePage;
  const canonical = `${WEBSITE_ORIGIN}${pathname === '/' ? '' : pathname}`;
  return {
    ...localized,
    applicationName: language === 'sr' ? 'Добротољубље' : 'Benevolence',
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false, noarchive: true },
    ...(indexable ? { alternates: { canonical } } : {}),
    openGraph: {
      title: localized.title,
      description: localized.description,
      ...(indexable ? { url: canonical } : {}),
      siteName: language === 'sr' ? 'Добротољубље' : 'Benevolence',
      locale: language === 'sr' ? 'sr_RS' : 'en_US',
      type: 'website',
      images: [{ url: `${WEBSITE_ORIGIN}/android-chrome-512x512.png`, width: 512, height: 512, alt: language === 'sr' ? 'Добротољубље' : 'Benevolence' }],
    },
    twitter: { card: 'summary', title: localized.title, description: localized.description, images: [`${WEBSITE_ORIGIN}/android-chrome-512x512.png`] },
    icons: {
      icon: [
        { url: '/favicon.ico' },
        { url: '/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
        { url: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
      ],
      apple: [{ url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }],
    },
    manifest: '/site.webmanifest',
  };
};

export const noindexWebMetadata = title => ({
  ...webPageMetadata('/'),
  title,
  robots: { index: false, follow: false, noarchive: true },
  alternates: undefined,
  openGraph: undefined,
  twitter: undefined,
});
