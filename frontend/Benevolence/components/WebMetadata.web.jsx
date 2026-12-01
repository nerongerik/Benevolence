import Head from 'expo-router/head';
import { usePathname } from 'expo-router';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import { PUBLIC_WEB_INDEXING, WEBSITE_ORIGIN, webPageMetadata } from '../helpers/webMetadata.mjs';

export default function WebMetadata() {
  const pathname = usePathname();
  const { language } = useWebLanguage();
  const metadata = webPageMetadata(pathname, language);
  const canonical = PUBLIC_WEB_INDEXING && metadata.robots.index
    ? `${WEBSITE_ORIGIN}${pathname === '/' ? '' : pathname}`
    : null;
  const robots = metadata.robots.index ? 'index, follow' : 'noindex, nofollow, noarchive';

  return <Head>
    <title>{metadata.title}</title>
    <meta name="description" content={metadata.description} />
    <meta name="application-name" content={metadata.applicationName} />
    <meta name="robots" content={robots} />
    {canonical && <link rel="canonical" href={canonical} />}
    <meta property="og:title" content={metadata.openGraph.title} />
    <meta property="og:description" content={metadata.openGraph.description} />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content={metadata.openGraph.locale} />
    <meta property="og:site_name" content={metadata.openGraph.siteName} />
    {canonical && <meta property="og:url" content={canonical} />}
    <meta property="og:image" content={`${WEBSITE_ORIGIN}/android-chrome-512x512.png`} />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content={metadata.title} />
    <meta name="twitter:description" content={metadata.description} />
  </Head>;
}
