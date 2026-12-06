import { Link } from 'expo-router';
import { useState } from 'react';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import './WebLanding.web.css';

const copy = {
  en: {
    nav: ['Source Code', 'Contact', 'Privacy', 'Sign In'],
    title: 'Benevolence',
    description: 'Benevolence is an open-source, ad-free, editorial collection of daily wisdom delivered right to your phone at no charge.',
    cta: 'Download on Google Play',
    languageLabel: 'Choose language',
    navigationLabel: 'Main navigation',
    menuOpen: 'Open menu',
    menuClose: 'Close menu',
  },
  sr: {
    nav: ['Изворни Код', 'Контакт', 'Приватност', 'Пријава'],
    title: 'Добротољубље',
    description: 'Добротољубље је бесплатна уредничка збирка свакодневних мудрости на вашем телефону без реклама.',
    cta: 'Преузмите на Google Play-у',
    languageLabel: 'Изаберите језик',
    navigationLabel: 'Главна навигација',
    menuOpen: 'Отвори мени',
    menuClose: 'Затвори мени',
  },
};

const navTargets = ['https://github.com/nerongerik/Benevolence', '/contact', '/privacy', '/login'];

function ArrowUpRight({ size = 13 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 17 17 7M7 7h10v10" /></svg>;
}

function GitHubMark({ size = 20 }) {
  return <svg aria-hidden="true" className="landing-github-mark" width={size} height={size} viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.64 0 8.13c0 3.59 2.29 6.64 5.47 7.71.4.08.55-.18.55-.39 0-.2-.01-.84-.01-1.53-2.01.38-2.53-.5-2.69-.96-.09-.23-.48-.96-.82-1.15-.28-.15-.68-.53-.01-.54.63-.01 1.08.59 1.23.83.72 1.23 1.87.88 2.33.67.07-.53.28-.88.51-1.08-1.78-.2-3.64-.9-3.64-4.02 0-.89.31-1.62.82-2.19-.08-.2-.36-1.04.08-2.16 0 0 .67-.22 2.2.84A7.52 7.52 0 0 1 8 3.89c.68 0 1.36.09 2 .27 1.53-1.06 2.2-.84 2.2-.84.44 1.12.16 1.96.08 2.16.51.57.82 1.3.82 2.19 0 3.13-1.87 3.82-3.65 4.02.29.25.54.74.54 1.51 0 1.09-.01 1.97-.01 2.24 0 .22.15.47.55.39A8.14 8.14 0 0 0 16 8.13C16 3.64 12.42 0 8 0Z" /></svg>;
}

function FlagIcon({ language }) {
  if (language === 'sr') return <svg aria-hidden="true" className="flag-icon" viewBox="0 0 24 16"><clipPath id="serbian-flag-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#serbian-flag-clip)"><path fill="#c6363c" d="M0 0h24v5.34H0z" /><path fill="#0c4076" d="M0 5.33h24v5.34H0z" /><path fill="#fff" d="M0 10.66h24V16H0z" /><path fill="#c6363c" d="M3.5 4h4v5.1l-2 1.2-2-1.2z" /><path fill="#fff" d="M3.1 3.2h4.8v1.4H3.1z" /></g></svg>;
  return <svg aria-hidden="true" className="flag-icon" viewBox="0 0 24 16"><clipPath id="uk-flag-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#uk-flag-clip)"><path fill="#012169" d="M0 0h24v16H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" /><path stroke="#c8102e" strokeWidth="1.7" d="m0 0 24 16M24 0 0 16" /><path fill="#fff" d="M9 0h6v16H9zM0 5h24v6H0z" /><path fill="#c8102e" d="M10.5 0h3v16h-3zM0 6.5h24v3H0z" /></g></svg>;
}

function GooglePlayMark() {
  return <svg aria-hidden="true" width="22" height="24" viewBox="0 0 24 24" fill="none"><path d="M3.5 2.8c-.3.3-.5.8-.5 1.5v15.4c0 .7.2 1.2.5 1.5l9-9.2-9-9.2Z" fill="#34A853" /><path d="m12.5 12 3.1-3.2L5.1 3c-.6-.3-1.2-.4-1.6-.2l9 9.2Z" fill="#4285F4" /><path d="m12.5 12-9 9.2c.4.2 1 .1 1.6-.2l10.5-5.8-3.1-3.2Z" fill="#FBBC04" /><path d="m12.5 12 3.1 3.2 4.7-2.6c1.2-.7 1.2-1.7 0-2.4l-4.7-2.6-3.1 3.2Z" fill="#EA4335" /></svg>;
}

function LanguageSwitch({ language, onChange, label }) {
  return (
    <div className="language-switch" role="group" aria-label={label}>
      <button className={language === 'en' ? 'language-option active' : 'language-option'} onClick={() => onChange('en')} aria-pressed={language === 'en'}>
        <FlagIcon language="en" /><span>EN</span>
      </button>
      <span className="language-divider" aria-hidden="true" />
      <button className={language === 'sr' ? 'language-option active' : 'language-option'} onClick={() => onChange('sr')} aria-pressed={language === 'sr'}>
        <FlagIcon language="sr" /><span>СР</span>
      </button>
    </div>
  );
}

export default function WebLanding() {
  const { language, setLanguage } = useWebLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const text = copy[language];
  const links = text.nav.map((label, index) => ({ label, href: navTargets[index], external: index === 0 }));

  return (
    <main className="benevolence-landing" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
      <section className="landing-hero" aria-labelledby="landing-hero-title">
        <div className="landing-hero-art" aria-hidden="true" />
        <div className="landing-hero-wash" aria-hidden="true" />
        <header className="landing-site-header">
          <div className="landing-wordmark"><img className="landing-logo" src="/benevolence-logo.png" alt="" /><span>{text.title}</span></div>
          <div className="landing-header-right">
            <LanguageSwitch language={language} onChange={setLanguage} label={text.languageLabel} />
            <nav className="landing-desktop-nav" aria-label={text.navigationLabel}>
              {links.map((link, index) => <Link key={link.href} href={link.href} target={link.external ? '_blank' : undefined} rel={link.external ? 'noreferrer' : undefined}>
                <span className="landing-nav-label">{index === 0 && <GitHubMark />}{link.label}</span>
              </Link>)}
            </nav>
            <button className="landing-menu-toggle" onClick={() => setMenuOpen(open => !open)} aria-label={menuOpen ? text.menuClose : text.menuOpen} aria-expanded={menuOpen}>
              <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
            </button>
          </div>
          <nav className={`landing-mobile-nav${menuOpen ? ' open' : ''}`} aria-hidden={!menuOpen} aria-label={text.navigationLabel}>{links.map((link, index) => <Link key={link.href} href={link.href} target={link.external ? '_blank' : undefined} rel={link.external ? 'noreferrer' : undefined} onClick={() => setMenuOpen(false)} tabIndex={menuOpen ? undefined : -1}><span className="landing-nav-label">{index === 0 && <GitHubMark size={16} />}{link.label}</span></Link>)}</nav>
        </header>

        <div className="landing-hero-content">
          <h1 id="landing-hero-title">{text.title}</h1>
          <p className="landing-hero-description">{text.description}</p>
          <a className="landing-play-button" href="https://play.google.com/store/apps/details?id=com.nerongerik.benevolence" aria-label={text.cta}>
            <GooglePlayMark />
            <strong>Google Play</strong>
            <ArrowUpRight size={17} />
          </a>
        </div>
        <p className="landing-developer-credit">developed by nerongerik</p>
      </section>
    </main>
  );
}
