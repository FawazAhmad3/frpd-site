import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import './AnnouncementHighlights.css';

interface Announcement {
  id: number;
  slug: string;
  title: string;
  summary?: string | null;
  published_at?: string | null;
  featured_media_id?: number | null;
}

interface PublicResponse {
  success: boolean;
  news?: Announcement[];
}

const labels: Record<string, { heading: string; latest: string; viewAll: string; readMore: string; empty: string }> = {
  en: { heading: 'Announcements & Notices', latest: 'LATEST ANNOUNCEMENT', viewAll: 'View all announcements', readMore: 'Read details', empty: 'New institutional announcements will appear here.' },
  ar: { heading: 'الإعلانات والإشعارات', latest: 'أحدث إعلان', viewAll: 'عرض جميع الإعلانات', readMore: 'اقرأ التفاصيل', empty: 'ستظهر الإعلانات المؤسسية الجديدة هنا.' },
  fr: { heading: 'Annonces et avis', latest: 'DERNIÈRE ANNONCE', viewAll: 'Voir toutes les annonces', readMore: 'Lire les détails', empty: 'Les nouvelles annonces institutionnelles apparaîtront ici.' },
  de: { heading: 'Ankündigungen und Hinweise', latest: 'NEUESTE ANKÜNDIGUNG', viewAll: 'Alle Ankündigungen ansehen', readMore: 'Details lesen', empty: 'Neue institutionelle Ankündigungen erscheinen hier.' },
  zh: { heading: '公告与通知', latest: '最新公告', viewAll: '查看所有公告', readMore: '阅读详情', empty: '新的机构公告将在此显示。' },
};

const dateLabel = (value: string | null | undefined, language: string) => {
  if (!value) return '';
  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function AnnouncementHighlights() {
  const { language } = useLanguage();
  const text = labels[language] || labels.en;
  const [items, setItems] = useState<Announcement[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ language, category: 'announcement', page: '1', per_page: '4' });
    fetch(`/api/news/public.php?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Announcements unavailable');
        return response.json() as Promise<PublicResponse>;
      })
      .then((data) => {
        if (data.success && Array.isArray(data.news)) setItems(data.news.slice(0, 4));
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setItems([]);
      });
    return () => controller.abort();
  }, [language]);

  if (!items.length) return null;

  const featured = items[0];
  return (
    <section className="frpd-announcements" aria-labelledby="frpd-announcements-title">
      <div className="frpd-announcement-alert" aria-label={text.latest}>
        <div className="frpd-announcement-alert-inner">
          <span className="frpd-announcement-pulse" aria-hidden="true" />
          <span className="frpd-announcement-alert-label">{text.latest}</span>
          <div className="frpd-announcement-marquee" role="region" aria-label={text.latest}>
            <div className="frpd-announcement-marquee-track">
              {[...items, ...items].map((item, index) => (
                <Link
                  key={`${item.id}-${index}`}
                  to={`/news/${encodeURIComponent(item.slug)}`}
                  className="frpd-announcement-marquee-item"
                  tabIndex={index >= items.length ? -1 : 0}
                >
                  <span className="frpd-announcement-marquee-dot" aria-hidden="true">◆</span>
                  {item.title}
                </Link>
              ))}
            </div>
          </div>
          <Link to={`/news/${encodeURIComponent(featured.slug)}`} className="frpd-announcement-alert-action" aria-label={text.readMore}>↗</Link>
        </div>
      </div>

      <div className="frpd-announcements-inner">
        <div className="frpd-announcements-heading">
          <div>
            <span className="frpd-announcements-eyebrow">FRPD • INSTITUTIONAL UPDATES</span>
            <h2 id="frpd-announcements-title">{text.heading}</h2>
          </div>
          <Link to="/news?category=announcement" className="frpd-announcements-view-all">{text.viewAll} <span aria-hidden="true">→</span></Link>
        </div>

        <div className="frpd-announcements-grid">
          {items.map((item, index) => (
            <article className={`frpd-announcement-card ${index === 0 ? 'frpd-announcement-card-featured' : ''}`} key={item.id}>
              <div className="frpd-announcement-card-top">
                <span className="frpd-announcement-tag">{index === 0 ? 'FEATURED' : 'ANNOUNCEMENT'}</span>
                <time>{dateLabel(item.published_at, language)}</time>
              </div>
              <h3><Link to={`/news/${encodeURIComponent(item.slug)}`}>{item.title}</Link></h3>
              {item.summary && <p>{item.summary}</p>}
              <Link to={`/news/${encodeURIComponent(item.slug)}`} className="frpd-announcement-read">{text.readMore} <span aria-hidden="true">↗</span></Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
