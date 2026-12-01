import { useWebLanguage } from '../contexts/WebLanguageContext';
import './WebSessionLoading.web.css';

const copy = {
  en: { brand: 'Benevolence', message: 'Loading session...' },
  sr: { brand: 'Добротољубље', message: 'Учитавање сесије...' },
};

export default function WebSessionLoading() {
  const { language } = useWebLanguage();
  const text = copy[language] ?? copy.en;

  return (
    <main className="session-loading-page" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
      <div className="session-loading-stage">
        <div className="session-loading-visual" aria-hidden="true">
          <img className="session-loading-backdrop" src="/benevolence-fresco.png" alt="" />
          <div className="session-loading-shade" />
        </div>

        <header className="session-loading-header">
          <div className="session-loading-wordmark">
            <img className="session-loading-logo" src="/benevolence-logo.png" alt="" width="48" height="48" />
            <span>{text.brand}</span>
          </div>
        </header>

        <section className="session-loading-message" aria-labelledby="session-loading-title" role="status" aria-live="polite">
          <span className="session-loading-spinner" aria-hidden="true" />
          <h1 id="session-loading-title">{text.message}</h1>
        </section>

        <p className="session-loading-developer-credit">developed by nerongerik</p>
      </div>
    </main>
  );
}
