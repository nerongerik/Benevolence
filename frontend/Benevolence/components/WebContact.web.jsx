import { Link } from 'expo-router';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import './WebContact.web.css';

const supportEmail = 'support@dobrotoljublje.com';

const copy = {
  en: {
    brand: 'Benevolence',
    home: 'Benevolence home',
    language: 'Choose language',
    title: 'Contact Benevolence',
    introduction: "Whether it's feedback, troubleshooting, business proposals, or a general inquiry, you're welcome to get in touch:",
    emailLabel: 'Email Benevolence',
    noteLabel: 'Note',
    note: "Please keep in mind that Benevolence isn't a commercial entity, and the response times from our volunteers may vary. We should get back to you within 24 hours.",
  },
  sr: {
    brand: 'Добротољубље',
    home: 'Добротољубље — почетна страница',
    language: 'Изаберите језик',
    title: 'Контактирајте Добротољубље',
    introduction: 'Било да су то повратне информације, уочене грешке, пословни предлози или општа питања, слободно нам пишите:',
    emailLabel: 'Пошаљите имејл Добротољубљу',
    noteLabel: 'Напомена',
    note: 'Молимо да имате на уму да Добротољубље не послује комерцијално и да време одазива наших добровољаца може варирати. Одговор можете очекивати у не више од 24 часа.',
  },
};

function Flag({ language }) {
  if (language === 'sr') return <svg className="contact-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="contact-sr-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#contact-sr-clip)"><path fill="#c6363c" d="M0 0h24v5.34H0z" /><path fill="#0c4076" d="M0 5.33h24v5.34H0z" /><path fill="#fff" d="M0 10.66h24V16H0z" /><path fill="#c6363c" d="M3.5 4h4v5.1l-2 1.2-2-1.2z" /><path fill="#fff" d="M3.1 3.2h4.8v1.4H3.1z" /></g></svg>;
  return <svg className="contact-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="contact-uk-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#contact-uk-clip)"><path fill="#012169" d="M0 0h24v16H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" /><path stroke="#c8102e" strokeWidth="1.7" d="m0 0 24 16M24 0 0 16" /><path fill="#fff" d="M9 0h6v16H9zM0 5h24v6H0z" /><path fill="#c8102e" d="M10.5 0h3v16h-3zM0 6.5h24v3H0z" /></g></svg>;
}

const MailIcon = () => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="14" rx="1" /><path d="m4 7 8 6 8-6" /></svg>;
const ArrowUpRight = () => <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 17 17 7M7 7h10v10" /></svg>;

export default function WebContact() {
  const { language, setLanguage } = useWebLanguage();
  const text = copy[language];

  return (
    <main className="contact-page" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
      <div className="contact-stage">
        <div className="contact-visual" aria-hidden="true">
          <div className="contact-backdrop" />
          <div className="contact-shade" />
        </div>

        <header className="contact-header">
          <Link className="contact-wordmark" href="/" aria-label={text.home}>
            <img className="contact-logo" src="/benevolence-logo.png" alt="" />
            <span>{text.brand}</span>
          </Link>
          <div className="contact-language" role="group" aria-label={text.language}>
            <button type="button" className={language === 'en' ? 'contact-language-option selected' : 'contact-language-option'} onClick={() => setLanguage('en')} aria-label="English" aria-pressed={language === 'en'}><Flag language="en" /><span>EN</span></button>
            <span className="contact-language-rule" aria-hidden="true" />
            <button type="button" className={language === 'sr' ? 'contact-language-option selected' : 'contact-language-option'} onClick={() => setLanguage('sr')} aria-label="Српски" aria-pressed={language === 'sr'}><Flag language="sr" /><span>СР</span></button>
          </div>
        </header>

        <section className="contact-content" aria-labelledby="contact-title">
          <div className="contact-main-copy">
            <h1 id="contact-title">{text.title}</h1>
            <p className="contact-introduction">{text.introduction}</p>
            <a className="contact-email" href={`mailto:${supportEmail}`} aria-label={`${text.emailLabel}: ${supportEmail}`}>
              <span className="contact-mail-icon"><MailIcon /></span>
              <span>{supportEmail}</span>
              <span className="contact-email-arrow"><ArrowUpRight /></span>
            </a>
          </div>

          <aside className="contact-note" aria-labelledby="contact-note-title">
            <p id="contact-note-title" className="contact-note-label">{text.noteLabel}</p>
            <span className="contact-note-rule" aria-hidden="true" />
            <p>{text.note}</p>
            <img className="contact-note-watermark" src="/benevolence-logo.png" alt="" />
          </aside>
        </section>

        <p className="contact-developer-credit">developed by nerongerik</p>
      </div>
    </main>
  );
}
