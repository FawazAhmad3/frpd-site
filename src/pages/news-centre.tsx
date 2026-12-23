import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import SEO from "../components/shared/SEO";
import "./news-centre.css";

type NewsItem = {
  id: number;
  category: string;
  slug: string;
  featured_media_id: number | null;
  published_at: string | null;
  created_at: string;
  title: string;
  summary: string | null;
};

type ApiResponse = {
  success: boolean;
  news?: NewsItem[];
  pagination?: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
  message?: string;
};

const copy: Record<string, Record<string, string>> = {
  en: {
    title: "News & Media Centre",
    intro:
      "Latest announcements, research updates, press releases, media coverage and achievements from FRPD.",
    all: "All categories",
    search: "Search news...",
    read: "Read more",
    empty: "No news articles are available yet.",
    loading: "Loading news...",
    error: "News could not be loaded. Please try again.",
    previous: "Previous",
    next: "Next",
    date: "Published",
    featured: "Featured stories",
    latest: "Latest news",
    breaking: "LATEST UPDATES",
    pause: "Pause slideshow",
    play: "Play slideshow",
    slide: "Go to story",
  },
  ar: {
    title: "مركز الأخبار والإعلام",
    intro:
      "أحدث إعلانات FRPD والتحديثات البحثية والبيانات الصحفية والتغطية الإعلامية والإنجازات.",
    all: "جميع الفئات",
    search: "ابحث في الأخبار...",
    read: "اقرأ المزيد",
    empty: "لا توجد أخبار متاحة حالياً.",
    loading: "جارٍ تحميل الأخبار...",
    error: "تعذر تحميل الأخبار. يرجى المحاولة مرة أخرى.",
    previous: "السابق",
    next: "التالي",
    date: "تاريخ النشر",
    featured: "أبرز الأخبار",
    latest: "آخر الأخبار",
    breaking: "آخر التحديثات",
    pause: "إيقاف العرض",
    play: "تشغيل العرض",
    slide: "انتقل إلى الخبر",
  },
  fr: {
    title: "Centre actualités et médias",
    intro:
      "Annonces, actualités de recherche, communiqués, couverture médiatique et réalisations de FRPD.",
    all: "Toutes les catégories",
    search: "Rechercher...",
    read: "Lire la suite",
    empty: "Aucun article disponible pour le moment.",
    loading: "Chargement des actualités...",
    error: "Impossible de charger les actualités.",
    previous: "Précédent",
    next: "Suivant",
    date: "Publié le",
    featured: "À la une",
    latest: "Dernières actualités",
    breaking: "DERNIÈRES MISES À JOUR",
    pause: "Mettre en pause",
    play: "Lire le diaporama",
    slide: "Voir l’article",
  },
  de: {
    title: "Nachrichten & Medien",
    intro:
      "Aktuelle Ankündigungen, Forschungsupdates, Pressemitteilungen, Medienberichte und Erfolge von FRPD.",
    all: "Alle Kategorien",
    search: "Nachrichten suchen...",
    read: "Weiterlesen",
    empty: "Derzeit sind keine Nachrichten verfügbar.",
    loading: "Nachrichten werden geladen...",
    error: "Nachrichten konnten nicht geladen werden.",
    previous: "Zurück",
    next: "Weiter",
    date: "Veröffentlicht",
    featured: "Im Fokus",
    latest: "Neueste Nachrichten",
    breaking: "AKTUELLE MELDUNGEN",
    pause: "Diashow pausieren",
    play: "Diashow starten",
    slide: "Artikel öffnen",
  },
  zh: {
    title: "新闻与媒体中心",
    intro: "FRPD 最新公告、研究动态、新闻稿、媒体报道和成果。",
    all: "所有类别",
    search: "搜索新闻...",
    read: "阅读更多",
    empty: "目前暂无新闻。",
    loading: "正在加载新闻...",
    error: "无法加载新闻，请重试。",
    previous: "上一页",
    next: "下一页",
    date: "发布日期",
    featured: "精选报道",
    latest: "最新新闻",
    breaking: "最新动态",
    pause: "暂停轮播",
    play: "播放轮播",
    slide: "查看报道",
  },
};

const categoryLabels: Record<string, Record<string, string>> = {
  en: {
    announcement: "Announcement",
    research_update: "Research Update",
    press_release: "Press Release",
    media_coverage: "Media Coverage",
    achievement: "Achievement",
  },
  ar: {
    announcement: "إعلان",
    research_update: "تحديث بحثي",
    press_release: "بيان صحفي",
    media_coverage: "تغطية إعلامية",
    achievement: "إنجاز",
  },
  fr: {
    announcement: "Annonce",
    research_update: "Actualité de recherche",
    press_release: "Communiqué",
    media_coverage: "Couverture médiatique",
    achievement: "Réalisation",
  },
  de: {
    announcement: "Ankündigung",
    research_update: "Forschungsupdate",
    press_release: "Pressemitteilung",
    media_coverage: "Medienbericht",
    achievement: "Erfolg",
  },
  zh: {
    announcement: "公告",
    research_update: "研究动态",
    press_release: "新闻稿",
    media_coverage: "媒体报道",
    achievement: "成就",
  },
};

const categories = [
  "announcement",
  "research_update",
  "press_release",
  "media_coverage",
  "achievement",
];
const mediaUrl = (item: NewsItem) =>
  item.featured_media_id
    ? `/api/news/media-file.php?id=${item.featured_media_id}`
    : "";

export default function NewsCentre() {
  const { language } = useLanguage();
  const text = copy[language] || copy.en;
  const labels = categoryLabels[language] || categoryLabels.en;
  const [items, setItems] = useState<NewsItem[]>([]);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({
      language,
      page: String(page),
      per_page: "12",
    });
    if (category) params.set("category", category);
    if (search.trim()) params.set("q", search.trim());
    return params.toString();
  }, [language, page, category, search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/news/public.php?${query}`, {
          signal: controller.signal,
        });
        const data: ApiResponse = await response.json();
        if (!response.ok || !data.success)
          throw new Error(data.message || text.error);
        setItems(data.news || []);
        setTotalPages(data.pagination?.total_pages || 1);
        setActiveSlide(0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setError(text.error);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, text.error]);

  const featured = items.slice(0, 3);
  const hasFilters = Boolean(category || search.trim());
  const showShowcase = !hasFilters && page === 1 && featured.length > 0;
  const stories = showShowcase ? items.slice(featured.length) : items;
  const currentSlide = featured[activeSlide] || featured[0];

  // Reveal news cards as they enter the viewport. The fallback keeps cards
  // visible in older browsers and when motion preferences disable animation.
  useEffect(() => {
    const cards = Array.from(
      document.querySelectorAll<HTMLElement>(".frpd-news-card"),
    );
    if (!cards.length) return;

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      cards.forEach((card) => card.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries, currentObserver) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add("is-visible");
            currentObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -35px 0px" },
    );

    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [stories, loading]);

  useEffect(() => {
    if (!showShowcase || paused || featured.length < 2) return;
    const timer = window.setInterval(
      () => setActiveSlide((current) => (current + 1) % featured.length),
      6500,
    );
    return () => window.clearInterval(timer);
  }, [showShowcase, paused, featured.length]);

  const formatDate = (value: string | null) => {
    if (!value) return "";
    const date = new Date(value.replace(" ", "T"));
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(language, {
          year: "numeric",
          month: "long",
          day: "numeric",
        });
  };

  const moveSlide = (direction: number) =>
    setActiveSlide(
      (current) => (current + direction + featured.length) % featured.length,
    );

  return (
    <>
      <SEO
        title={`${text.title} | FRPD`}
        description={text.intro}
        canonicalUrl="/news"
      />
      <main className="min-h-[60vh] frpd-news-page">
        <section className="frpd-news-masthead">
          <div className="frpd-news-masthead-inner">
            <span className="frpd-news-eyebrow">
              FIRM OF RESEARCH, POLICY AND DEVELOPMENT
            </span>
            <h1>{text.title}</h1>
            <p>{text.intro}</p>
            <span className="frpd-news-masthead-rule" aria-hidden="true" />
          </div>
        </section>

        {!loading && !error && items.length > 0 && (
          <>
            {showShowcase && currentSlide && (
              <section
                className="frpd-news-featured-wrap"
                aria-label={text.featured}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
              >
                <div className="frpd-news-section-heading">
                  <span>{text.featured}</span>
                  <i />
                </div>
                <div className="frpd-news-featured" key={currentSlide.id}>
                  <div className="frpd-news-featured-image">
                    {mediaUrl(currentSlide) ? (
                      <img
                        src={mediaUrl(currentSlide)}
                        alt={currentSlide.title}
                        fetchPriority="high"
                      />
                    ) : (
                      <div className="frpd-news-image-placeholder">
                        <span>FRPD</span>
                      </div>
                    )}
                    <div className="frpd-news-featured-shade" />
                  </div>
                  <div className="frpd-news-featured-copy">
                    <span className="frpd-news-category">
                      {labels[currentSlide.category] || currentSlide.category}
                    </span>
                    <time>{formatDate(currentSlide.published_at)}</time>
                    <h2>{currentSlide.title}</h2>
                    {currentSlide.summary && <p>{currentSlide.summary}</p>}
                    <Link
                      to={`/news/${encodeURIComponent(currentSlide.slug)}`}
                      className="frpd-news-read-featured"
                    >
                      {text.read}
                      <span aria-hidden="true">↗</span>
                    </Link>
                  </div>
                  {featured.length > 1 && (
                    <div className="frpd-news-carousel-controls">
                      <button
                        type="button"
                        onClick={() => moveSlide(-1)}
                        aria-label={text.previous}
                      >
                        ‹
                      </button>
                      <span>
                        {String(activeSlide + 1).padStart(2, "0")} /{" "}
                        {String(featured.length).padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveSlide(1)}
                        aria-label={text.next}
                      >
                        ›
                      </button>
                      <button
                        type="button"
                        className="frpd-news-pause"
                        onClick={() => setPaused((value) => !value)}
                        aria-label={paused ? text.play : text.pause}
                      >
                        {paused ? "▶" : "Ⅱ"}
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}
            {showShowcase && items.length > 1 && (
              <div className="frpd-news-ticker" aria-label={text.latest}>
                <span className="frpd-news-ticker-label">{text.breaking}</span>
                <div className="frpd-news-ticker-window">
                  <div className="frpd-news-ticker-track">
                    {[...items, ...items].map((item, index) => (
                      <Link
                        key={`${item.id}-${index}`}
                        to={`/news/${encodeURIComponent(item.slug)}`}
                      >
                        {item.title}
                        <b aria-hidden="true">◆</b>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <section className="frpd-news-content max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="frpd-news-section-heading frpd-news-latest-heading">
            <span>{text.latest}</span>
            <i />
          </div>
          <div className="flex flex-col md:flex-row gap-4 md:items-center md:justify-between mb-8">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setCategory("");
                  setPage(1);
                }}
                className={`px-4 py-2 rounded-full text-sm font-semibold border ${!category ? "bg-brand-accent text-white border-brand-accent" : "bg-white text-gray-700 border-gray-200 hover:border-brand-accent"}`}
              >
                {text.all}
              </button>
              {categories.map((item) => (
                <button
                  key={item}
                  onClick={() => {
                    setCategory(item);
                    setPage(1);
                  }}
                  className={`px-4 py-2 rounded-full text-sm font-semibold border ${category === item ? "bg-brand-accent text-white border-brand-accent" : "bg-white text-gray-700 border-gray-200 hover:border-brand-accent"}`}
                >
                  {labels[item]}
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder={text.search}
              aria-label={text.search}
              className="w-full md:max-w-xs rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-200 focus:border-brand-accent"
            />
          </div>

          {loading && (
            <p className="py-12 text-center text-gray-500">{text.loading}</p>
          )}
          {!loading && error && (
            <p role="alert" className="py-12 text-center text-red-600">
              {error}
            </p>
          )}
          {!loading && !error && items.length === 0 && (
            <p className="py-16 text-center text-gray-500">{text.empty}</p>
          )}
          {!loading && !error && items.length > 0 && stories.length === 0 && (
            <p className="py-8 text-center text-gray-500">{text.empty}</p>
          )}

          {!loading && !error && stories.length > 0 && (
            <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
              {stories.map((item, index) => (
                <article
                  key={item.id}
                  className="frpd-news-card frpd-news-reveal"
                >
                  {mediaUrl(item) ? (
                    <Link
                      to={`/news/${encodeURIComponent(item.slug)}`}
                      className="frpd-news-card-image"
                    >
                      <img
                        src={mediaUrl(item)}
                        alt={item.title}
                        loading="lazy"
                      />
                    </Link>
                  ) : (
                    <div className="frpd-news-card-image frpd-news-card-placeholder">
                      <span>FRPD</span>
                    </div>
                  )}
                  <div className="frpd-news-card-body">
                    <div className="frpd-news-card-meta">
                      <span>{labels[item.category] || item.category}</span>
                      <time>{formatDate(item.published_at)}</time>
                    </div>
                    <h2>{item.title}</h2>
                    {item.summary && <p>{item.summary}</p>}
                    <Link
                      to={`/news/${encodeURIComponent(item.slug)}`}
                      className="frpd-news-card-link"
                    >
                      {text.read}
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {!loading && !error && totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 mt-10">
              <button
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
                className="px-4 py-2 rounded-lg border border-gray-300 disabled:opacity-40"
              >
                {text.previous}
              </button>
              <span className="text-sm text-gray-600">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
                className="px-4 py-2 rounded-lg border border-gray-300 disabled:opacity-40"
              >
                {text.next}
              </button>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
