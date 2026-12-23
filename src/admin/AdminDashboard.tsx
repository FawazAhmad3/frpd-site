import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PublicationsManager from './PublicationsManager';
import NewsManager from './NewsManager';
import MediaLibrary from './MediaLibrary';
import EventsManager from './EventsManager';
import CareersManager from './CareersManager';
import ResearchProjectsManager from './ResearchProjectsManager';
import ConsultancyManager from './ConsultancyManager';
import ResearchTeamManager from './ResearchTeamManager';
import CertificatesManager from './CertificatesManager';
import './dashboard.css';

interface AdminUser { id: number; name: string; email: string; role: string; }
interface MetricResult { total: number; items: any[]; }
interface DashboardStats {
  news: { total: number; published: number; draft: number; archived: number };
  publications: { total: number; published: number; draft: number; archived: number };
  media: number;
  recent: Array<{ id: string; title: string; type: string; status: string; date: string }>;
}

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '⌂' },
  { id: 'publications', label: 'Publications', icon: '▤' },
  { id: 'news', label: 'News & Media Centre', icon: '▣' },
  { id: 'events', label: 'Events & Workshops', icon: '▦' },
  { id: 'careers', label: 'Careers', icon: '▥' },
  { id: 'research', label: 'Research Projects', icon: '⌕' },
  { id: 'research-team', label: 'Research Team', icon: '♙' },
  { id: 'certificates', label: 'Certificates', icon: '▧' },
  { id: 'consultancy', label: 'Consultancy Management', icon: '◇' },
  { id: 'media', label: 'Media Library', icon: '▧' },
  { id: 'users', label: 'User Management', icon: '♙' },
  { id: 'languages', label: 'Languages', icon: '文' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
];

const emptyStats: DashboardStats = {
  news: { total: 0, published: 0, draft: 0, archived: 0 },
  publications: { total: 0, published: 0, draft: 0, archived: 0 },
  media: 0,
  recent: [],
};

async function readMetric(url: string, collection: 'news' | 'publications' | 'items'): Promise<MetricResult> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.message || 'Unable to load dashboard statistics.');
  return {
    total: Number(data.pagination?.total ?? data.pagination?.total_count ?? 0),
    items: Array.isArray(data[collection]) ? data[collection] : [],
  };
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [csrfToken, setCsrfToken] = useState('');
  const [checking, setChecking] = useState(true);
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [loggingOut, setLoggingOut] = useState(false);
  const [stats, setStats] = useState<DashboardStats>(emptyStats);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');

  useEffect(() => {
    let active = true;
    async function verifySession() {
      try {
        const response = await fetch('/api/auth/me.php', {
          method: 'GET', credentials: 'include', cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok || !data.success || !data.user || data.user.role !== 'Super Administrator') {
          navigate('/admin/login', { replace: true });
          return;
        }
        if (active) {
          setUser(data.user);
          setCsrfToken(data.csrf_token || '');
        }
      } catch {
        navigate('/admin/login', { replace: true });
      } finally {
        if (active) setChecking(false);
      }
    }
    verifySession();
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    if (activeMenu !== 'dashboard' || !user) return;
    let active = true;
    async function loadDashboardStats() {
      setStatsLoading(true);
      setStatsError('');
      try {
        const [newsAll, newsPublished, newsDraft, newsArchived,
          pubsAll, pubsPublished, pubsDraft, pubsArchived, media, recentNews, recentPubs] = await Promise.all([
          readMetric('/api/news/index.php?page=1&per_page=1', 'news'),
          readMetric('/api/news/index.php?page=1&per_page=1&status=published', 'news'),
          readMetric('/api/news/index.php?page=1&per_page=1&status=draft', 'news'),
          readMetric('/api/news/index.php?page=1&per_page=1&status=archived', 'news'),
          readMetric('/api/publications/index.php?page=1&per_page=1', 'publications'),
          readMetric('/api/publications/index.php?page=1&per_page=1&status=published', 'publications'),
          readMetric('/api/publications/index.php?page=1&per_page=1&status=draft', 'publications'),
          readMetric('/api/publications/index.php?page=1&per_page=1&status=archived', 'publications'),
          readMetric('/api/media-library/index.php?page=1&per_page=1&type=all', 'items'),
          readMetric('/api/news/index.php?page=1&per_page=5', 'news'),
          readMetric('/api/publications/index.php?page=1&per_page=5', 'publications'),
        ]);
        const recent = [
          ...recentNews.items.map(item => ({
            id: `news-${item.id}`, title: item.title || item.slug || 'Untitled news',
            type: 'News', status: item.status || 'draft',
            date: item.updated_at || item.created_at || item.published_at || '',
          })),
          ...recentPubs.items.map(item => ({
            id: `publication-${item.id}`, title: item.title || item.slug || 'Untitled publication',
            type: 'Publication', status: item.status || 'draft',
            date: item.updated_at || item.created_at || item.publication_date || '',
          })),
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 6);
        if (active) setStats({
          news: { total: newsAll.total, published: newsPublished.total, draft: newsDraft.total, archived: newsArchived.total },
          publications: { total: pubsAll.total, published: pubsPublished.total, draft: pubsDraft.total, archived: pubsArchived.total },
          media: media.total,
          recent,
        });
      } catch (error) {
        if (active) setStatsError(error instanceof Error ? error.message : 'Dashboard statistics could not be loaded.');
      } finally {
        if (active) setStatsLoading(false);
      }
    }
    loadDashboardStats();
    return () => { active = false; };
  }, [activeMenu, user]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const response = await fetch('/api/auth/logout.php', {
        method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!response.ok) throw new Error('Logout failed');
      navigate('/admin/login', { replace: true });
    } catch {
      alert('Unable to log out. Please try again.');
      setLoggingOut(false);
    }
  }

  if (checking) return <div className="dashboard-loading"><div className="dashboard-loader" /><p>Verifying secure administrator access...</p></div>;
  if (!user) return null;

  const currentMenu = menuItems.find(item => item.id === activeMenu);
  const maxContent = Math.max(stats.news.total, stats.publications.total, stats.media, 1);
  const formatDate = (value: string) => {
    if (!value) return '—';
    const date = new Date(value.replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
  };

  return (
    <div className="cms-shell">
      <aside className="cms-sidebar">
        <div className="cms-brand">
          <div className="cms-brand-copy">
            <img className="cms-brand-logo" src="/assets/icons/logo.png" alt="Firm of Research, Policy and Development" />
            <span>CONTENT MANAGEMENT</span>
          </div>
        </div>
        <div className="cms-sidebar-label">MAIN MENU</div>
        <nav className="cms-navigation">
          {menuItems.map(item => (
            <button key={item.id} className={`cms-nav-item ${activeMenu === item.id ? 'active' : ''}`}
              onClick={() => setActiveMenu(item.id)} type="button">
              <span className="cms-nav-icon">{item.icon}</span><span>{item.label}</span>
              {activeMenu === item.id && <span className="cms-nav-indicator" />}
            </button>
          ))}
        </nav>
        <div className="cms-sidebar-bottom">
          <div className="cms-secure-label"><span className="cms-status-dot" />Secure administrator session</div>
          <button className="cms-logout-button" onClick={handleLogout} disabled={loggingOut} type="button">
            <span>↪</span>{loggingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </aside>

      <main className="cms-main">
        <header className="cms-topbar">
          <div><span className="cms-breadcrumb">FRPD / Administration</span><h1>{currentMenu?.label || 'Dashboard'}</h1></div>
          <div className="cms-profile">
            <div className="cms-profile-avatar">{user.name.charAt(0).toUpperCase()}</div>
            <div className="cms-profile-info"><strong>{user.name}</strong><span>{user.role}</span></div>
          </div>
        </header>

        <div className="cms-content">
          {activeMenu === 'dashboard' ? (
            <>
              <section className="cms-welcome">
                <div className="cms-welcome-copy">
                  <span className="cms-eyebrow">ADMINISTRATION OVERVIEW</span>
                  <h2>Welcome to FRPD CMS</h2>
                  <p>Manage website content, publications, research resources and institutional activities from one place.</p>
                </div>
                <div className="cms-welcome-brand">
                  <img src="/assets/icons/logo.png" alt="FRPD — Firm of Research, Policy and Development" />
                </div>
              </section>

              <section className="cms-section-heading">
                <div><h2>Content Overview</h2><p>Live totals from your FRPD content management system.</p></div>
                <span className="cms-live-label"><i />{statsLoading ? 'Updating' : 'Live data'}</span>
              </section>

              {statsError && <div className="cms-stats-error" role="status">{statsError} The module links below remain available.</div>}

              <section className="cms-stat-grid">
                <article className="cms-stat-card">
                  <div className="cms-stat-top"><span className="cms-stat-icon news">▣</span><span className="cms-stat-label">NEWS & MEDIA</span></div>
                  <strong className="cms-stat-value">{statsLoading ? '…' : stats.news.total}</strong>
                  <div className="cms-stat-breakdown"><span><b>{stats.news.published}</b> Published</span><span><b>{stats.news.draft}</b> Drafts</span><span><b>{stats.news.archived}</b> Archived</span></div>
                  <button onClick={() => setActiveMenu('news')} type="button">Manage news <span>→</span></button>
                </article>
                <article className="cms-stat-card">
                  <div className="cms-stat-top"><span className="cms-stat-icon publications">▤</span><span className="cms-stat-label">PUBLICATIONS</span></div>
                  <strong className="cms-stat-value">{statsLoading ? '…' : stats.publications.total}</strong>
                  <div className="cms-stat-breakdown"><span><b>{stats.publications.published}</b> Published</span><span><b>{stats.publications.draft}</b> Drafts</span><span><b>{stats.publications.archived}</b> Archived</span></div>
                  <button onClick={() => setActiveMenu('publications')} type="button">Manage publications <span>→</span></button>
                </article>
                <article className="cms-stat-card">
                  <div className="cms-stat-top"><span className="cms-stat-icon media">▧</span><span className="cms-stat-label">MEDIA LIBRARY</span></div>
                  <strong className="cms-stat-value">{statsLoading ? '…' : stats.media}</strong>
                  <div className="cms-stat-note">Files available to your account</div>
                  <button onClick={() => setActiveMenu('media')} type="button">Open media library <span>→</span></button>
                </article>
              </section>

              <section className="cms-dashboard-lower">
                <div className="cms-panel cms-overview-panel">
                  <div className="cms-panel-heading"><div><span className="cms-eyebrow">AT A GLANCE</span><h2>Content distribution</h2></div></div>
                  {[
                    { label: 'News & Media', value: stats.news.total, color: 'blue' },
                    { label: 'Publications', value: stats.publications.total, color: 'green' },
                    { label: 'Media files', value: stats.media, color: 'teal' },
                  ].map(item => (
                    <div className="cms-bar-row" key={item.label}>
                      <div><span>{item.label}</span><b>{statsLoading ? '…' : item.value}</b></div>
                      <div className="cms-bar-track"><span className={item.color} style={{ width: `${Math.max(item.value / maxContent * 100, item.value ? 4 : 0)}%` }} /></div>
                    </div>
                  ))}
                  <p className="cms-chart-caption">Counts reflect records visible to the signed-in administrator.</p>
                </div>

                <div className="cms-panel cms-activity-panel">
                  <div className="cms-panel-heading"><div><span className="cms-eyebrow">LATEST RECORDS</span><h2>Recent content activity</h2></div></div>
                  {statsLoading ? <p className="cms-empty-state">Loading recent records…</p> : stats.recent.length ? (
                    <div className="cms-activity-list">
                      {stats.recent.map(item => (
                        <div className="cms-activity-item" key={item.id}>
                          <span className={`cms-activity-dot ${item.type === 'News' ? 'news' : 'publication'}`} />
                          <div className="cms-activity-copy"><strong>{item.title}</strong><span>{item.type} · {formatDate(item.date)}</span></div>
                          <span className={`cms-status-pill ${item.status}`}>{item.status}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="cms-empty-state">No news or publication records found yet.</p>}
                </div>
              </section>

              <section className="cms-quick-actions">
                <div><span className="cms-eyebrow">SHORTCUTS</span><h2>Quick actions</h2></div>
                <button onClick={() => setActiveMenu('news')} type="button"><b>＋</b> Add News</button>
                <button onClick={() => setActiveMenu('publications')} type="button"><b>＋</b> Add Publication</button>
                <button onClick={() => setActiveMenu('media')} type="button"><b>↑</b> Upload / Manage Media</button>
              </section>

              <section className="cms-account-panel">
                <div><span className="cms-eyebrow">ACCOUNT INFORMATION</span><h2>Administrator Profile</h2></div>
                <div className="cms-account-details">
                  <div><span>Full Name</span><strong>{user.name}</strong></div>
                  <div><span>Email Address</span><strong>{user.email}</strong></div>
                  <div><span>Access Role</span><strong>{user.role}</strong></div>
                </div>
              </section>
            </>
          ) : activeMenu === 'publications' ? (
            <PublicationsManager csrfToken={csrfToken} user={user} />
          ) : activeMenu === 'news' ? (
            <NewsManager />
          ) : activeMenu === 'media' ? (
            <MediaLibrary />
          ) : activeMenu === 'events' ? (
            <EventsManager csrfToken={csrfToken} />
          ) : activeMenu === 'careers' ? (
            <CareersManager csrfToken={csrfToken} />
          ) : activeMenu === 'research' ? (
            <ResearchProjectsManager csrfToken={csrfToken} />
          ) : activeMenu === 'consultancy' ? (
            <ConsultancyManager csrfToken={csrfToken} />
          ) : activeMenu === 'research-team' ? (
            <ResearchTeamManager csrfToken={csrfToken} />
          ) : activeMenu === 'certificates' ? (
            <CertificatesManager csrfToken={csrfToken} />
          ) : (
            <section className="cms-coming-soon">
              <div className="cms-coming-icon">{currentMenu?.icon}</div>
              <span className="cms-eyebrow">FRPD CONTENT MANAGEMENT</span>
              <h2>{currentMenu?.label}</h2>
              <p>This module is part of the FRPD CMS development plan. Its database connection and management functions will be implemented in the next development stage.</p>
              <button type="button" onClick={() => setActiveMenu('dashboard')}>Return to Dashboard</button>
            </section>
          )}
          <footer className="cms-footer"><span>Firm of Research, Policy and Development</span><span>FRPD CMS · 2026</span></footer>
        </div>
      </main>
    </div>
  );
}
