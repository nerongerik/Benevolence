import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import AuthorManager from './AuthorManager';
import WisdomManager from './WisdomManager';
import InboxManager from './InboxManager';
import { useSession } from '../contexts/SessionContext';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import './Dashboard.web.css';

const copy = {
  en: { brand: 'Benevolence', language: 'Choose language', nav: 'Dashboard sections', authors: 'Authors', wisdoms: 'Wisdoms', inbox: 'Inbox', logout: 'Log out' },
  sr: { brand: 'Добротољубље', language: 'Изаберите језик', nav: 'Одељци уредничке табле', authors: 'Аутори', wisdoms: 'Мудрости', inbox: 'Предлози', logout: 'Одјава' },
};

const Icon = ({ name }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={name === 'authors' ? 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.87m-2-12a4 4 0 0 1 0 7.75' : name === 'wisdoms' ? 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 4v15.5M6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5' : name === 'inbox' ? 'M4 4h16v16H4zM4 14h4l2 3h4l2-3h4' : 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9'} /></svg>;

function Flag({ language }) {
  if (language === 'sr') return <svg className="dashboard-flag" viewBox="0 0 24 16" aria-hidden="true"><path fill="#c6363c" d="M0 0h24v5.34H0z" /><path fill="#0c4076" d="M0 5.33h24v5.34H0z" /><path fill="#fff" d="M0 10.66h24V16H0z" /></svg>;
  return <svg className="dashboard-flag" viewBox="0 0 24 16" aria-hidden="true"><path fill="#012169" d="M0 0h24v16H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" /><path stroke="#c8102e" strokeWidth="1.7" d="m0 0 24 16M24 0 0 16" /><path fill="#fff" d="M9 0h6v16H9zM0 5h24v6H0z" /><path fill="#c8102e" d="M10.5 0h3v16h-3zM0 6.5h24v3H0z" /></svg>;
}

export default function DashboardFrame() {
  const router = useRouter();
  const session = useSession();
  const { language, setLanguage } = useWebLanguage();
  const [section, setSection] = useState('authors');
  const [loggingOut, setLoggingOut] = useState(false);
  const text = copy[language];
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await session.logout();
    router.replace('/login');
  };

  return <main className="dashboard-page" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
    <div className="dashboard-backdrop" aria-hidden="true" /><div className="dashboard-shade" aria-hidden="true" />
    <header className="dashboard-header">
      <Link className="dashboard-wordmark" href="/" aria-label={text.brand}><img src="/benevolence-logo.png" alt="" /><span>{text.brand}</span></Link>
      <div className="dashboard-language" role="group" aria-label={text.language}>
        {['en', 'sr'].map((item, index) => <span className="dashboard-language-choice" key={item}>{index === 1 && <i aria-hidden="true" />}<button type="button" className={language === item ? 'selected' : ''} onClick={() => setLanguage(item)} aria-pressed={language === item}><Flag language={item} />{item === 'en' ? 'EN' : 'СР'}</button></span>)}
      </div>
    </header>
    <div className="dashboard-content">
      <nav className="dashboard-navigation" aria-label={text.nav}>
        <div className="dashboard-nav-list">{['authors', 'wisdoms', 'inbox'].map(item => <button type="button" className={section === item ? 'active' : ''} key={item} onClick={() => setSection(item)}><Icon name={item} /><span>{text[item]}</span></button>)}</div>
        <button className="dashboard-logout" type="button" disabled={loggingOut} onClick={logout}><Icon name="logout" /><span>{text.logout}</span></button>
      </nav>
      <section className="dashboard-panel">
        {section === 'authors' ? <AuthorManager language={language} /> : section === 'inbox' ? <InboxManager language={language} /> : <WisdomManager language={language} />}
      </section>
    </div>
    <p className="dashboard-developer-credit">developed by nerongerik</p>
  </main>;
}
