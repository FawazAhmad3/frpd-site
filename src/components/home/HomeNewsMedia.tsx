import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import './HomeNewsMedia.css';

type NewsItem = {
  id: number;
  category: string;
  slug: string;
  featured_media_id: number | null;
  published_at: string | null;
  title: string;
  summary: string | null;
};
type ApiResponse = { success: boolean; news?: NewsItem[] };

const copy: Record<string, Record<string, string>> = {
  en: { eyebrow: 'FRPD • NEWSROOM', title: 'News & Media', intro: 'The latest institutional announcements, research developments and media coverage.', lead: 'TOP STORY', latest: 'LATEST UPDATES', read: 'Read story', all: 'Explore all News & Media', media: 'FRPD in the Media', mediaIntro: 'Explore external coverage and media mentions featuring FRPD.', coverage: 'View media coverage', loading: 'Loading newsroom updates…' },
  ar: { eyebrow: 'FRPD • غرفة الأخبار', title: 'الأخبار والإعلام', intro: 'أحدث الإعلانات المؤسسية والتطورات البحثية والتغطية الإعلامية.', lead: 'أهم خبر', latest: 'آخر التحديثات', read: 'اقرأ الخبر', all: 'استكشف جميع الأخبار والإعلام', media: 'FRPD في وسائل الإعلام', mediaIntro: 'استكشف التغطية الخارجية والإشارات الإعلامية التي تتناول FRPD.', coverage: 'عرض التغطية الإعلامية', loading: 'جارٍ تحميل تحديثات غرفة الأخبار…' },
  fr: { eyebrow: 'FRPD • ACTUALITÉS', title: 'Actualités et médias', intro: 'Annonces institutionnelles, actualités de recherche et couverture médiatique.', lead: 'À LA UNE', latest: 'DERNIÈRES ACTUALITÉS', read: 'Lire l’article', all: 'Voir toutes les actualités', media: 'FRPD dans les médias', mediaIntro: 'Découvrez les mentions et la couverture médiatique de FRPD.', coverage: 'Voir la couverture', loading: 'Chargement des actualités…' },
  de: { eyebrow: 'FRPD • REDAKTION', title: 'Nachrichten & Medien', intro: 'Aktuelle institutionelle Meldungen, Forschungsentwicklungen und Medienberichte.', lead: 'SCHLAGZEILE', latest: 'NEUESTE MELDUNGEN', read: 'Artikel lesen', all: 'Alle Nachrichten ansehen', media: 'FRPD in den Medien', mediaIntro: 'Entdecken Sie externe Berichte und Medienerwähnungen zu FRPD.', coverage: 'Medienberichte ansehen', loading: 'Nachrichten werden geladen…' },
  zh: { eyebrow: 'FRPD • 新闻中心', title: '新闻与媒体', intro: '最新机构公告、研究进展和媒体报道。', lead: '头条新闻', latest: '最新动态', read: '阅读报道', all: '浏览全部新闻与媒体', media: '媒体中的 FRPD', mediaIntro: '查看有关 FRPD 的外部报道和媒体提及。', coverage: '查看媒体报道', loading: '正在加载新闻…' },
};
const categories: Record<string, Record<string, string>> = {
  en: { announcement: 'Announcement', research_update: 'Research Update', press_release: 'Press Release', media_coverage: 'Media Coverage', achievement: 'Achievement' },
  ar: { announcement: 'إعلان', research_update: 'تحديث بحثي', press_release: 'بيان صحفي', media_coverage: 'تغطية إعلامية', achievement: 'إنجاز' },
  fr: { announcement: 'Annonce', research_update: 'Actualité de recherche', press_release: 'Communiqué', media_coverage: 'Couverture médiatique', achievement: 'Réalisation' },
  de: { announcement: 'Ankündigung', research_update: 'Forschungsupdate', press_release: 'Pressemitteilung', media_coverage: 'Medienbericht', achievement: 'Erfolg' },
  zh: { announcement: '公告', research_update: '研究动态', press_release: '新闻稿', media_coverage: '媒体报道', achievement: '成就' },
};

function formatDate(value: string | null, language: string) {
  if (!value) return '';
  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

function NewsImage({ item, className = '' }: { item: NewsItem; className?: string }) {
  return item.featured_media_id ? (
    <img className={className} src={`/api/news/media-file.php?id=${item.featured_media_id}`} alt="" loading="lazy" />
  ) : (
    <div className={`frpd-home-news-image-placeholder ${className}`} aria-hidden="true"><span>FRPD</span></div>
  );
}

export default function HomeNewsMedia() {
  const { language } = useLanguage();
  const t = copy[language] || copy.en;
  const categoryLabels = categories[language] || categories.en;
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ language, page: '1', per_page: '12' });
    fetch(`/api/news/public.php?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('News unavailable');
        return response.json() as Promise<ApiResponse>;
      })
      .then((data) => setItems(data.success && Array.isArray(data.news) ? data.news : []))
      .catch((error) => { if (error.name !== 'AbortError') setItems([]); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [language]);

  if (!loading && !items.length) return null;

  const lead = items[0];
  const updates = items.slice(1, 3);
  const media = items.find((item) => item.category === 'media_coverage');

  return (
    <section className="frpd-home-news" aria-labelledby="frpd-home-news-title">
      <div className="frpd-home-news-inner">
        <div className="frpd-home-news-heading">
          <div>
            <span className="frpd-home-news-eyebrow">{t.eyebrow}</span>
            <h2 id="frpd-home-news-title">{t.title}</h2>
            <p>{t.intro}</p>
          </div>
          <Link to="/news" className="frpd-home-news-all">{t.all} <span aria-hidden="true">→</span></Link>
        </div>

        <div className="frpd-home-news-label-row"><span>{t.lead}</span><i /></div>
        {loading ? <div className="frpd-home-news-loading" aria-live="polite">{t.loading}</div> : lead && (
          <div className="frpd-home-news-editorial">
            <article className="frpd-home-news-lead">
              <Link to={`/news/${encodeURIComponent(lead.slug)}`} className="frpd-home-news-lead-image" aria-label={lead.title}>
                <NewsImage item={lead} />
                <span className="frpd-home-news-image-shade" />
              </Link>
              <div className="frpd-home-news-lead-content">
                <div className="frpd-home-news-meta">
                  <span className="frpd-home-news-category">{categoryLabels[lead.category] || lead.category}</span>
                  <time>{formatDate(lead.published_at, language)}</time>
                </div>
                <h3><Link to={`/news/${encodeURIComponent(lead.slug)}`}>{lead.title}</Link></h3>
                {lead.summary && <p>{lead.summary}</p>}
                <Link to={`/news/${encodeURIComponent(lead.slug)}`} className="frpd-home-news-read">{t.read} <span aria-hidden="true">↗</span></Link>
              </div>
            </article>

            <aside className="frpd-home-news-updates" aria-label={t.latest}>
              <div className="frpd-home-news-updates-heading">{t.latest}</div>
              {updates.map((item) => (
                <article className="frpd-home-news-update" key={item.id}>
                  <Link to={`/news/${encodeURIComponent(item.slug)}`} className="frpd-home-news-update-image" aria-label={item.title}><NewsImage item={item} /></Link>
                  <div className="frpd-home-news-update-content">
                    <div className="frpd-home-news-meta"><span className="frpd-home-news-category">{categoryLabels[item.category] || item.category}</span><time>{formatDate(item.published_at, language)}</time></div>
                    <h3><Link to={`/news/${encodeURIComponent(item.slug)}`}>{item.title}</Link></h3>
                    {item.summary && <p>{item.summary}</p>}
                    <Link to={`/news/${encodeURIComponent(item.slug)}`} className="frpd-home-news-read">{t.read} <span aria-hidden="true">↗</span></Link>
                  </div>
                </article>
              ))}
              {!updates.length && <p className="frpd-home-news-no-updates">{t.all}</p>}
            </aside>
          </div>
        )}

        {media && (
          <div className="frpd-home-news-media-feature">
            <div className="frpd-home-news-media-mark" aria-hidden="true">FRPD</div>
            <div className="frpd-home-news-media-copy"><span>{categoryLabels.media_coverage}</span><h3>{t.media}</h3><p>{t.mediaIntro}</p></div>
            <Link to="/news?category=media_coverage">{t.coverage} <span aria-hidden="true">→</span></Link>
          </div>
        )}

        <div className="frpd-home-news-bottom"><span>FRPD • Newsroom</span><Link to="/news">{t.all} <span aria-hidden="true">→</span></Link></div>
      </div>
    </section>
  );
}
