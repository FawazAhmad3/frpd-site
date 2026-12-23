import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import SEO from "../components/shared/SEO";
import "./news-detail.css";

type Translation = {
  title: string;
  summary: string | null;
  content: string | null;
  seo_title: string | null;
  seo_description: string | null;
};

type NewsRecord = {
  id: number;
  category: string;
  slug: string;
  featured_media_id: number | null;
  published_at: string | null;
  translations: Record<string, Translation>;
  translation: Translation;
};

type RelatedNewsItem = {
  id: number;
  category: string;
  slug: string;
  featured_media_id: number | null;
  published_at: string | null;
  title: string;
  summary: string | null;
};

type PublicListResponse = {
  success: boolean;
  news?: RelatedNewsItem[];
};

const labels: Record<string, Record<string, string>> = {
  en: {
    back: "Back to News & Media",
    published: "Published",
    loading: "Loading article...",
    error: "This news article could not be found.",
    announcement: "Announcement",
    research_update: "Research Update",
    press_release: "Press Release",
    media_coverage: "Media Coverage",
    achievement: "Achievement",
    share: "Share this article",
    facebook: "Facebook",
    linkedin: "LinkedIn",
    whatsapp: "WhatsApp",
    copy: "Copy link",
    copied: "Link copied",
    related: "Related News",
    previous: "Previous Article",
    next: "Next Article",
    publisher: "Published by FRPD",
    readMore: "Read more",
  },
  ar: {
    back: "العودة إلى الأخبار والإعلام",
    published: "تاريخ النشر",
    loading: "جارٍ تحميل المقال...",
    error: "تعذر العثور على هذا الخبر.",
    announcement: "إعلان",
    research_update: "تحديث بحثي",
    press_release: "بيان صحفي",
    media_coverage: "تغطية إعلامية",
    achievement: "إنجاز",
    share: "شارك هذا المقال",
    facebook: "فيسبوك",
    linkedin: "لينكدإن",
    whatsapp: "واتساب",
    copy: "نسخ الرابط",
    copied: "تم نسخ الرابط",
    related: "أخبار ذات صلة",
    previous: "المقال السابق",
    next: "المقال التالي",
    publisher: "النشر بواسطة FRPD",
    readMore: "اقرأ المزيد",
  },
  fr: {
    back: "Retour aux actualités",
    published: "Publié le",
    loading: "Chargement...",
    error: "Cet article est introuvable.",
    announcement: "Annonce",
    research_update: "Actualité de recherche",
    press_release: "Communiqué",
    media_coverage: "Couverture médiatique",
    achievement: "Réalisation",
    share: "Partager cet article",
    facebook: "Facebook",
    linkedin: "LinkedIn",
    whatsapp: "WhatsApp",
    copy: "Copier le lien",
    copied: "Lien copié",
    related: "Actualités connexes",
    previous: "Article précédent",
    next: "Article suivant",
    publisher: "Publié par FRPD",
    readMore: "Lire la suite",
  },
  de: {
    back: "Zurück zu Nachrichten",
    published: "Veröffentlicht",
    loading: "Artikel wird geladen...",
    error: "Dieser Artikel wurde nicht gefunden.",
    announcement: "Ankündigung",
    research_update: "Forschungsupdate",
    press_release: "Pressemitteilung",
    media_coverage: "Medienbericht",
    achievement: "Erfolg",
    share: "Diesen Artikel teilen",
    facebook: "Facebook",
    linkedin: "LinkedIn",
    whatsapp: "WhatsApp",
    copy: "Link kopieren",
    copied: "Link kopiert",
    related: "Ähnliche Nachrichten",
    previous: "Vorheriger Artikel",
    next: "Nächster Artikel",
    publisher: "Veröffentlicht von FRPD",
    readMore: "Weiterlesen",
  },
  zh: {
    back: "返回新闻与媒体",
    published: "发布日期",
    loading: "正在加载文章...",
    error: "找不到这篇新闻。",
    announcement: "公告",
    research_update: "研究动态",
    press_release: "新闻稿",
    media_coverage: "媒体报道",
    achievement: "成就",
    share: "分享本文",
    facebook: "Facebook",
    linkedin: "LinkedIn",
    whatsapp: "WhatsApp",
    copy: "复制链接",
    copied: "链接已复制",
    related: "相关新闻",
    previous: "上一篇",
    next: "下一篇",
    publisher: "由 FRPD 发布",
    readMore: "阅读更多",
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

// Allow only basic article-formatting elements and safe HTTP(S) links.
// This prevents stored article markup from injecting scripts or event handlers.
const sanitizeArticleHtml = (html: string): string => {
  const parser = new DOMParser();
  const documentNode = parser.parseFromString(html || "", "text/html");
  const allowedTags = new Set([
    "P",
    "BR",
    "STRONG",
    "B",
    "EM",
    "I",
    "U",
    "H2",
    "H3",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "A",
  ]);

  const cleanNode = (node: Node): void => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as HTMLElement;
        if (!allowedTags.has(element.tagName)) {
          if (
            [
              "SCRIPT",
              "STYLE",
              "IFRAME",
              "OBJECT",
              "EMBED",
              "SVG",
              "MATH",
            ].includes(element.tagName)
          ) {
            element.remove();
          } else {
            cleanNode(element);
            element.replaceWith(...Array.from(element.childNodes));
          }
          return;
        }

        const href =
          element.tagName === "A" ? element.getAttribute("href") : null;
        Array.from(element.attributes).forEach((attribute) =>
          element.removeAttribute(attribute.name),
        );

        if (element.tagName === "A" && href) {
          try {
            const parsed = new URL(href, window.location.origin);
            if (["http:", "https:"].includes(parsed.protocol)) {
              element.setAttribute("href", parsed.href);
              element.setAttribute("target", "_blank");
              element.setAttribute("rel", "noopener noreferrer");
            }
          } catch {
            // Invalid links are rendered as plain linked text without an href.
          }
        }
        cleanNode(element);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.parentNode?.removeChild(child);
      }
    });
  };

  cleanNode(documentNode.body);
  return documentNode.body.innerHTML;
};

export default function NewsDetail() {
  const { slug = "" } = useParams();
  const { language } = useLanguage();
  const text = labels[language] || labels.en;
  const categories = categoryLabels[language] || categoryLabels.en;
  const [news, setNews] = useState<NewsRecord | null>(null);
  const [relatedNews, setRelatedNews] = useState<RelatedNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [readingProgress, setReadingProgress] = useState(0);

  useEffect(() => {
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
      setReadingProgress(Math.min(100, Math.max(0, progress)));
    };
    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, [news, loading]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNews(null);
    fetch(
      `/api/news/public.php?slug=${encodeURIComponent(slug)}&language=${encodeURIComponent(language)}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success || !data.news)
          throw new Error("Not found");
        setNews(data.news);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setNews(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [slug, language]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/news/public.php?language=${encodeURIComponent(language)}&page=1&per_page=24`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        const data: PublicListResponse = await response.json();
        if (!response.ok || !data.success)
          throw new Error("Unable to load related news");
        setRelatedNews(data.news || []);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setRelatedNews([]);
      });
    return () => controller.abort();
  }, [language]);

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

  const articleUrl = typeof window !== "undefined" ? window.location.href : "";
  const shareTitle = news?.translation.title || "";

  const shareUrl = (service: "facebook" | "linkedin" | "whatsapp") => {
    const encodedUrl = encodeURIComponent(articleUrl);
    const encodedTitle = encodeURIComponent(shareTitle);
    if (service === "facebook")
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    if (service === "linkedin")
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
    return `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`;
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(articleUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this article link:", articleUrl);
    }
  };

  const navigation = useMemo(() => {
    if (!news)
      return {
        previous: null as RelatedNewsItem | null,
        next: null as RelatedNewsItem | null,
        related: [] as RelatedNewsItem[],
      };
    const currentIndex = relatedNews.findIndex((item) => item.id === news.id);
    const previous =
      currentIndex >= 0 ? relatedNews[currentIndex + 1] || null : null;
    const next =
      currentIndex > 0 ? relatedNews[currentIndex - 1] || null : null;
    const candidates = relatedNews.filter((item) => item.id !== news.id);
    const sameCategory = candidates.filter(
      (item) => item.category === news.category,
    );
    const otherCategory = candidates.filter(
      (item) => item.category !== news.category,
    );
    return {
      previous,
      next,
      related: [...sameCategory, ...otherCategory].slice(0, 3),
    };
  }, [news, relatedNews]);

  if (loading)
    return (
      <main className="max-w-4xl mx-auto px-4 py-20 text-center text-gray-500">
        {text.loading}
      </main>
    );
  if (!news)
    return (
      <main className="max-w-4xl mx-auto px-4 py-20 text-center">
        <p className="text-lg text-gray-600 mb-6">{text.error}</p>
        <Link
          to="/news"
          className="text-brand-accent font-semibold hover:underline"
        >
          {text.back}
        </Link>
      </main>
    );

  const translation = news.translation;
  const category = text[news.category] || news.category;
  const isRtl = language === "ar";

  return (
    <>
      <SEO
        title={`${translation.seo_title || translation.title} | FRPD`}
        description={translation.seo_description || translation.summary || ""}
        canonicalUrl={`/news/${encodeURIComponent(news.slug)}`}
      />
      <div
        className="frpd-reading-progress"
        role="progressbar"
        aria-label="Article reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(readingProgress)}
      >
        <span style={{ transform: `scaleX(${readingProgress / 100})` }} />
      </div>
      <main className="bg-brand-gray frpd-article-page">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-12">
          <Link
            to="/news"
            className="inline-flex items-center gap-2 text-brand-accent font-semibold hover:underline mb-7"
          >
            {isRtl ? "→" : "←"} {text.back}
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-10 xl:gap-14 items-start">
            <article className="min-w-0 bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-8 lg:p-10">
              <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <span className="rounded-full bg-blue-50 text-brand-accent px-3 py-1 font-bold">
                  {category}
                </span>
                {news.published_at && (
                  <time className="text-gray-500">
                    {text.published}: {formatDate(news.published_at)}
                  </time>
                )}
                <span className="text-gray-500">{text.publisher}</span>
              </div>

              <h1
                className="text-3xl sm:text-4xl lg:text-5xl font-bold text-brand-dark leading-[1.15] tracking-tight mb-7"
                dir={isRtl ? "rtl" : undefined}
              >
                {translation.title}
              </h1>

              {news.featured_media_id && (
                <figure className="mb-8 sm:mb-10">
                  <img
                    src={`/api/news/media-file.php?id=${news.featured_media_id}`}
                    alt={translation.title}
                    className="w-full max-h-[620px] object-cover rounded-xl bg-gray-100"
                  />
                </figure>
              )}

              {translation.summary && (
                <p
                  className="text-lg sm:text-xl text-gray-600 leading-relaxed font-medium border-l-4 border-brand-accent pl-5 mb-9"
                  dir={isRtl ? "rtl" : undefined}
                >
                  {translation.summary}
                </p>
              )}

              <div
                dir={isRtl ? "rtl" : undefined}
                className="frpd-news-article-content"
                dangerouslySetInnerHTML={{
                  __html: sanitizeArticleHtml(translation.content || ""),
                }}
              />

              <div className="frpd-news-share">
                <h2 className="frpd-news-share-title">{text.share}</h2>
                <p className="frpd-news-share-subtitle">
                  Share this article with your network.
                </p>
                <div className="frpd-news-share-actions">
                  <a
                    href={shareUrl("facebook")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="frpd-news-share-button frpd-news-share-facebook"
                    aria-label={text.facebook}
                    title={text.facebook}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.3v3.2h2.8V21h3.4Z"/></svg>
                    <span>{text.facebook}</span>
                  </a>
                  <a
                    href={shareUrl("linkedin")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="frpd-news-share-button frpd-news-share-linkedin"
                    aria-label={text.linkedin}
                    title={text.linkedin}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.5 8.5A2 2 0 1 0 6.5 4.5a2 2 0 0 0 0 4ZM4.8 10h3.4v10H4.8V10Zm5.3 0h3.2v1.4h.1c.4-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.1 3.9 4.8V20H17v-4.9c0-1.2 0-2.7-1.7-2.7s-1.9 1.3-1.9 2.6V20h-3.3V10Z"/></svg>
                    <span>{text.linkedin}</span>
                  </a>
                  <a
                    href={shareUrl("whatsapp")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="frpd-news-share-button frpd-news-share-whatsapp"
                    aria-label={text.whatsapp}
                    title={text.whatsapp}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2a9.6 9.6 0 0 0-8.2 14.6L2.5 21l4.4-1.2A9.6 9.6 0 1 0 12 2.2Zm0 17.4a7.8 7.8 0 0 1-4-1.1l-.3-.2-2.6.7.7-2.5-.2-.3A7.8 7.8 0 1 1 12 19.6Zm4.3-5.8c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1-.2.2-.6.8-.8 1-.1.2-.3.2-.5.1-1.4-.7-2.3-1.3-3.2-2.9-.2-.3.2-.4.6-1.1.1-.2 0-.4 0-.5l-.7-1.7c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.2.2-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
                    <span>{text.whatsapp}</span>
                  </a>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="frpd-news-share-button frpd-news-share-copy"
                    aria-label={copied ? text.copied : text.copy}
                    title={copied ? text.copied : text.copy}
                  >
                    {copied ? (
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6"/></svg>
                    ) : (
                      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>
                    )}
                    <span>{copied ? text.copied : text.copy}</span>
                  </button>
                </div>
              </div>

              {(navigation.previous || navigation.next) && (
                <nav
                  aria-label="Article navigation"
                  className="mt-9 grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {navigation.previous ? (
                    <Link
                      to={`/news/${encodeURIComponent(navigation.previous.slug)}`}
                      className="rounded-xl border border-gray-200 p-4 hover:border-brand-accent transition-colors"
                    >
                      <span className="block text-xs text-gray-500 mb-1">
                        {text.previous}
                      </span>
                      <span className="font-semibold text-brand-dark line-clamp-2">
                        {navigation.previous.title}
                      </span>
                    </Link>
                  ) : (
                    <span />
                  )}
                  {navigation.next && (
                    <Link
                      to={`/news/${encodeURIComponent(navigation.next.slug)}`}
                      className="rounded-xl border border-gray-200 p-4 text-left sm:text-right hover:border-brand-accent transition-colors"
                    >
                      <span className="block text-xs text-gray-500 mb-1">
                        {text.next}
                      </span>
                      <span className="font-semibold text-brand-dark line-clamp-2">
                        {navigation.next.title}
                      </span>
                    </Link>
                  )}
                </nav>
              )}
            </article>

            <aside className="lg:sticky lg:top-8">
              <div className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
                <h2 className="text-lg font-bold text-brand-dark mb-5">
                  {text.related}
                </h2>
                {navigation.related.length > 0 ? (
                  <div className="space-y-5">
                    {navigation.related.map((item) => (
                      <article key={item.id} className="group">
                        {item.featured_media_id && (
                          <Link
                            to={`/news/${encodeURIComponent(item.slug)}`}
                            className="block aspect-[16/9] rounded-lg overflow-hidden bg-gray-100 mb-3"
                          >
                            <img
                              src={`/api/news/media-file.php?id=${item.featured_media_id}`}
                              alt={item.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </Link>
                        )}
                        <p className="text-xs font-bold uppercase tracking-wide text-brand-accent mb-1">
                          {categories[item.category] || item.category}
                        </p>
                        <Link
                          to={`/news/${encodeURIComponent(item.slug)}`}
                          className="font-semibold leading-snug text-brand-dark hover:text-brand-accent transition-colors"
                        >
                          {item.title}
                        </Link>
                        {item.published_at && (
                          <time className="block text-xs text-gray-500 mt-2">
                            {formatDate(item.published_at)}
                          </time>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">FRPD</p>
                )}
                <Link
                  to="/news"
                  className="inline-flex mt-6 text-sm font-semibold text-brand-accent hover:underline"
                >
                  {text.back} →
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </>
  );
}
