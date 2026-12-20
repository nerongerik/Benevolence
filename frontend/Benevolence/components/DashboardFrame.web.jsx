import { useRouter } from 'expo-router';
import { useState } from 'react';
import AuthorManager from './AuthorManager';
import WisdomManager from './WisdomManager';
import InboxManager from './InboxManager';
import { useSession } from '../contexts/SessionContext';
import { DashboardDataProvider } from '../contexts/DashboardDataContext.web';
import './Dashboard.web.css';

const copy = { nav: 'Dashboard sections', authors: 'Authors', wisdoms: 'Wisdoms', inbox: 'Inbox', logout: 'Log out' };

const Icon = ({ name }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={name === 'authors' ? 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.87m-2-12a4 4 0 0 1 0 7.75' : name === 'wisdoms' ? 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 4v15.5M6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5' : name === 'inbox' ? 'M4 4h16v16H4zM4 14h4l2 3h4l2-3h4' : 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9'} /></svg>;

export default function DashboardFrame() {
  const router = useRouter();
  const session = useSession();
  const [section, setSection] = useState('authors');
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await session.logout();
    router.replace('/login');
  };

  return <DashboardDataProvider><main className="dashboard-page" lang="en">
    <div className="dashboard-backdrop" aria-hidden="true" /><div className="dashboard-shade" aria-hidden="true" />
    <div className="dashboard-content">
      <nav className="dashboard-navigation" aria-label={copy.nav}>
        <div className="dashboard-nav-list">{['authors', 'wisdoms', 'inbox'].map(item => <button type="button" className={section === item ? 'active' : ''} key={item} onClick={() => setSection(item)}><Icon name={item} /><span>{copy[item]}</span></button>)}</div>
        <button className="dashboard-logout" type="button" disabled={loggingOut} onClick={logout}><Icon name="logout" /><span>{copy.logout}</span></button>
      </nav>
      <section className="dashboard-panel">
        {section === 'authors' ? <AuthorManager language="en" /> : section === 'inbox' ? <InboxManager language="en" /> : <WisdomManager language="en" />}
      </section>
    </div>
  </main></DashboardDataProvider>;
}
