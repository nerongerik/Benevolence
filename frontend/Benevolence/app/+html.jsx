import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

const fontGate = `
(() => {
  const reveal = () => document.documentElement.classList.remove('fonts-loading');
  const timeout = setTimeout(reveal, 4000);
  if (!document.fonts) return reveal();
  Promise.all([
    document.fonts.load('400 16px Literata'),
    document.fonts.load('500 16px Literata'),
    document.fonts.load('600 16px Literata'),
    document.fonts.load('700 16px Literata'),
    document.fonts.load('italic 400 16px Literata'),
  ]).then(() => { clearTimeout(timeout); reveal(); }, reveal);
})();`;

const gateStyles = `
html.fonts-loading body{margin:0;background:#453b31 url('/benevolence-fresco.png') center 44%/cover fixed no-repeat}
html.fonts-loading #root{visibility:hidden;animation:benevolence-font-fallback 0s 4s forwards}
@keyframes benevolence-font-fallback{to{visibility:visible}}
`;

export default function Root({ children }) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return <html {...htmlAttributes} className="fonts-loading" lang="en">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <ScrollViewStyleReset />
      <link rel="preload" href="/fonts/Literata-Regular.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
      <style dangerouslySetInnerHTML={{ __html: gateStyles }} />
      {headNodes}
    </head>
    <body {...bodyAttributes}>
      {children}
      {bodyNodes}
      <script dangerouslySetInnerHTML={{ __html: fontGate }} />
    </body>
  </html>;
}
