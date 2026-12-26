import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import globalData from "../../data/global.json";

const navigationLabels: Record<
  string,
  {
    home: string;
    work: string;
    programs: string;
    publications: string;
    news: string;
    data: string;
    certificate: string;
    about: string;
    contact: string;
    portal: string;
  }
> = {
  en: {
    home: "Home",
    work: "Our Work",
    programs: "Programs & Events",
    publications: "Publications",
    news: "News & Media",
    data: "Data Hub",
    certificate: "Certificate Verification",
    about: "About Us",
    contact: "Contact Us",
    portal: "Portal Login",
  },
  ar: {
    home: "الرئيسية",
    work: "أعمالنا",
    programs: "البرامج والفعاليات",
    publications: "المنشورات",
    news: "الأخبار والإعلام",
    data: "مركز البيانات",
    certificate: "التحقق من الشهادات",
    about: "من نحن",
    contact: "اتصل بنا",
    portal: "دخول البوابة",
  },
  fr: {
    home: "Accueil",
    work: "Nos activités",
    programs: "Programmes et événements",
    publications: "Publications",
    news: "Actualités et médias",
    data: "Centre de données",
    certificate: "Vérification des certificats",
    about: "À propos",
    contact: "Contactez-nous",
    portal: "Connexion au portail",
  },
  de: {
    home: "Startseite",
    work: "Unsere Arbeit",
    programs: "Programme & Veranstaltungen",
    publications: "Publikationen",
    news: "Nachrichten & Medien",
    data: "Datenzentrum",
    certificate: "Zertifikatsprüfung",
    about: "Über uns",
    contact: "Kontakt",
    portal: "Portal-Login",
  },
  zh: {
    home: "首页",
    work: "我们的工作",
    programs: "项目与活动",
    publications: "出版物",
    news: "新闻与媒体",
    data: "数据中心",
    certificate: "证书验证",
    about: "关于我们",
    contact: "联系我们",
    portal: "门户登录",
  },
};

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { language, setLanguage } = useLanguage();

  const t = (globalData as any)[language].nav;
  const labels = navigationLabels[language] || navigationLabels.en;

  const isActive = (path: string) => location.pathname === path;

  const workPaths = [
    "/pages/research-wing",
    "/pages/online-courses",
    "/pages/capacity-building",
    "/pages/consultancy",
  ];

  const aboutPaths = ["/pages/mandate", "/pages/careers"];

  const workActive = workPaths.includes(location.pathname);
  const aboutActive = aboutPaths.includes(location.pathname);

  const closeMobile = () => setMobileOpen(false);

  const workLinks = [
    { to: "/pages/research-wing", label: t.research },
    { to: "/pages/online-courses", label: t.onlineCourses },
    { to: "/pages/capacity-building", label: t.capacityBuilding },
    { to: "/pages/consultancy", label: t.policyAdvisory },
  ];

  const aboutLinks = [
    { to: "/pages/mandate", label: t.mandate },
    { to: "/pages/careers", label: t.careers },
  ];

  const languages = [
    { code: "en", label: "English" },
    { code: "ar", label: "العربية (Arabic)" },
    { code: "fr", label: "Français (French)" },
    { code: "de", label: "Deutsch (German)" },
    { code: "zh", label: "中文 (Chinese)" },
  ];

  const navLinkClass =
    "relative whitespace-nowrap text-[12px] font-semibold text-brand-dark hover:text-brand-accent transition-colors duration-200 after:content-[''] after:absolute after:left-0 after:-bottom-1 after:h-[2px] after:w-0 after:bg-brand-accent after:transition-all after:duration-300 hover:after:w-full";

  const dropdownButtonClass =
    "relative flex items-center gap-1 whitespace-nowrap text-[12px] font-semibold text-brand-dark hover:text-brand-accent transition-colors duration-200 after:content-[''] after:absolute after:left-0 after:-bottom-1 after:h-[2px] after:w-0 after:bg-brand-accent after:transition-all after:duration-300 hover:after:w-full";

  const dropdownMenuClass =
    "dropdown-menu absolute top-full left-0 mt-3 min-w-[230px] bg-white text-brand-dark rounded-lg shadow-xl border border-gray-100 z-50 py-2";

  return (
    <nav
      className="nav-animate sticky top-0 z-50 bg-white text-brand-dark border-b border-gray-100 shadow-[0_3px_14px_rgba(15,23,42,0.10)]"
      aria-label="Main navigation"
    >
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 xl:px-8 2xl:px-10">
        {/* Main Header */}
        <div className="flex items-center justify-between min-h-[88px] gap-3">
          {/* FRPD Logo */}
          <Link
            to="/"
            className="flex items-center flex-shrink-0 group"
            aria-label="FRPD Home"
            onClick={closeMobile}
          >
            <img
              src="/assets/icons/logo.png"
              alt="Firm of Research, Policy and Development"
              className="w-[175px] sm:w-[195px] xl:w-[205px] h-auto max-h-[70px] object-contain transition-transform duration-200 group-hover:scale-[1.02]"
            />
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden 2xl:flex items-center justify-end flex-1 gap-3">
            {/* Home */}
            <Link
              to="/"
              className={`${navLinkClass} ${isActive("/") ? "text-brand-accent" : ""}`}
            >
              {labels.home}
            </Link>

            {/* Our Work */}
            <div className="relative dropdown group">
              <button
                type="button"
                aria-haspopup="true"
                className={`${dropdownButtonClass} ${workActive ? "text-brand-accent" : ""}`}
              >
                {labels.work}
                <i className="fas fa-chevron-down text-[9px] ml-0.5" />
              </button>

              <div className={dropdownMenuClass}>
                {workLinks.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`block px-5 py-3 text-sm hover:bg-gray-50 hover:text-brand-accent transition-colors ${
                      isActive(item.to) ? "text-brand-accent font-semibold" : ""
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            {/* Programs & Events */}
            <Link to="/pages/workshops-events" className={navLinkClass}>
              {labels.programs}
            </Link>

            {/* Publications */}
            <Link
              to="/pages/publications"
              className={`${navLinkClass} ${isActive("/pages/publications") ? "text-brand-accent" : ""}`}
            >
              {labels.publications}
            </Link>

            {/* News & Media */}
            <Link
              to="/news"
              className={`${navLinkClass} ${location.pathname.startsWith("/news") ? "text-brand-accent" : ""}`}
            >
              {labels.news}
            </Link>

            {/* Data Hub */}
            <Link
              to="/pages/datahub"
              className={`${navLinkClass} ${isActive("/pages/datahub") ? "text-brand-accent" : ""}`}
            >
              {labels.data}
            </Link>

            {/* Certificate Verification */}
            <Link
              to="/certificate-verification"
              className={`${navLinkClass} ${isActive("/certificate-verification") ? "text-brand-accent" : ""}`}
            >
              {labels.certificate}
            </Link>

            {/* About Us */}
            <div className="relative dropdown group">
              <button
                type="button"
                aria-haspopup="true"
                className={`${dropdownButtonClass} ${aboutActive ? "text-brand-accent" : ""}`}
              >
                {labels.about}
                <i className="fas fa-chevron-down text-[9px] ml-0.5" />
              </button>

              <div
                className={`${dropdownMenuClass} left-auto right-0 min-w-[175px]`}
              >
                {aboutLinks.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`block px-5 py-3 text-sm hover:bg-gray-50 hover:text-brand-accent transition-colors ${
                      isActive(item.to) ? "text-brand-accent font-semibold" : ""
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            {/* Contact Us */}
            <Link
              to="/pages/contact"
              className="whitespace-nowrap bg-brand-accent text-white text-[12px] font-semibold px-4 py-2.5 rounded-full hover:bg-blue-600 transition-colors shadow-sm"
            >
              {labels.contact}
            </Link>

            {/* Portal Login */}
            <Link
              to="/admin/dashboard"
              className="whitespace-nowrap border border-brand-accent text-brand-accent text-[12px] font-semibold px-4 py-2.5 rounded-full hover:bg-brand-accent hover:text-white transition-colors"
            >
              {labels.portal}
            </Link>

            {/* Language Selector */}
            <div className="relative dropdown group flex-shrink-0">
              <button
                type="button"
                aria-label="Select language"
                aria-haspopup="true"
                className="flex items-center gap-1.5 text-brand-dark hover:text-brand-accent text-xs font-semibold px-2 py-2 transition-colors"
              >
                <i className="fas fa-globe text-sm" />
                <span className="uppercase">{language}</span>
                <i className="fas fa-chevron-down text-[9px]" />
              </button>

              <div
                className={`${dropdownMenuClass} left-auto right-0 min-w-[165px]`}
              >
                {languages.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLanguage(item.code as any)}
                    className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 hover:text-brand-accent transition-colors ${
                      language === item.code
                        ? "font-bold text-brand-accent"
                        : ""
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tablet / Mobile Controls */}
          <div className="2xl:hidden flex items-center gap-2">
            {/* Compact Language Selector */}
            <div className="relative dropdown group">
              <button
                type="button"
                aria-label="Select language"
                className="flex items-center gap-1.5 px-2 py-2 text-sm text-brand-dark"
              >
                <i className="fas fa-globe" />
                <span className="uppercase text-xs font-semibold">
                  {language}
                </span>
                <i className="fas fa-chevron-down text-[9px]" />
              </button>

              <div
                className={`${dropdownMenuClass} left-auto right-0 min-w-[165px]`}
              >
                {languages.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLanguage(item.code as any)}
                    className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 hover:text-brand-accent ${
                      language === item.code
                        ? "font-bold text-brand-accent"
                        : ""
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="flex items-center justify-center w-11 h-11 rounded-lg text-brand-dark hover:bg-gray-100 transition-colors"
              aria-label={
                mobileOpen ? "Close navigation menu" : "Open navigation menu"
              }
              aria-expanded={mobileOpen}
            >
              <i
                className={`fas ${mobileOpen ? "fa-times" : "fa-bars"} text-xl`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet Navigation */}
      {mobileOpen && (
        <div className="2xl:hidden bg-white border-t border-gray-100 shadow-lg">
          <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-3 max-h-[75vh] overflow-y-auto">
            <Link
              to="/"
              onClick={closeMobile}
              className="block px-4 py-3 rounded-lg text-sm font-semibold text-brand-dark hover:bg-gray-50 hover:text-brand-accent"
            >
              {labels.home}
            </Link>

            {/* Our Work */}
            <div className="px-4 pt-3 pb-1 text-sm font-semibold text-brand-dark">
              {labels.work}
            </div>

            {workLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={closeMobile}
                className="block pl-8 pr-4 py-2.5 text-sm text-gray-600 hover:text-brand-accent hover:bg-gray-50 rounded-lg"
              >
                {item.label}
              </Link>
            ))}

            {/* Main links */}
            {[
              { to: "/pages/workshops-events", label: labels.programs },
              { to: "/pages/publications", label: labels.publications },
              { to: "/news", label: labels.news },
              { to: "/pages/datahub", label: labels.data },
              { to: "/certificate-verification", label: labels.certificate },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={closeMobile}
                className={`block px-4 py-3 rounded-lg text-sm font-semibold hover:bg-gray-50 hover:text-brand-accent ${
                  isActive(item.to) ? "text-brand-accent" : "text-brand-dark"
                }`}
              >
                {item.label}
              </Link>
            ))}

            {/* About Us */}
            <div className="px-4 pt-3 pb-1 text-sm font-semibold text-brand-dark">
              {labels.about}
            </div>

            {aboutLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={closeMobile}
                className="block pl-8 pr-4 py-2.5 text-sm text-gray-600 hover:text-brand-accent hover:bg-gray-50 rounded-lg"
              >
                {item.label}
              </Link>
            ))}

            <div className="grid grid-cols-2 gap-3 px-4 pt-4 pb-3">
              <Link
                to="/pages/contact"
                onClick={closeMobile}
                className="text-center bg-brand-accent text-white px-3 py-3 rounded-full text-sm font-semibold hover:bg-blue-600 transition-colors"
              >
                {labels.contact}
              </Link>

              <Link
                to="/admin/dashboard"
                onClick={closeMobile}
                className="text-center border border-brand-accent text-brand-accent px-3 py-3 rounded-full text-sm font-semibold hover:bg-brand-accent hover:text-white transition-colors"
              >
                {labels.portal}
              </Link>
            </div>

            {/* Mobile Language Selector */}
            <div className="border-t border-gray-100 mt-2 pt-4 px-4 pb-3">
              <span className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
                Switch Language
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {languages.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setLanguage(item.code as any);
                      closeMobile();
                    }}
                    className={`px-3 py-2.5 rounded-lg text-sm font-medium ${
                      language === item.code
                        ? "bg-brand-accent text-white"
                        : "bg-gray-50 text-brand-dark hover:bg-gray-100"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
