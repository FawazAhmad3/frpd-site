import { useEffect, useMemo, useState } from 'react';
import CardResearch from '../components/research/CardResearch';
import ModalResearch from '../components/research/ModalResearch';
import researchDataAll from '../data/research-wing.json';
import { useLanguage } from '../context/LanguageContext';
import globalData from '../data/global.json';
import SEO from '../components/shared/SEO';

type ResearchItem = any;
type Researcher = {full_name:string;designation:string|null;institution:string|null;qualification:string|null;expertise:string|null;photo_url:string|null;linkedin_url:string|null;website_url:string|null;biography:string|null};

export default function ResearchWing() {
  const { language } = useLanguage();
  const langData = (researchDataAll as any)[language] || (researchDataAll as any).en;
  const [cmsProjects, setCmsProjects] = useState<any[]>([]);
  const [researchers, setResearchers] = useState<Researcher[]>([]);
  useEffect(() => {
    let active = true;
    fetch(`/api/research/public.php?language=${language}`, { cache: 'no-store' })
      .then(response => response.json())
      .then(data => { if (active && data.success && Array.isArray(data.projects)) setCmsProjects(data.projects); })
      .catch(() => { if (active) setCmsProjects([]); });
    return () => { active = false; };
  }, [language]);
  useEffect(() => {
    let active = true;
    fetch(`/api/research-team/public.php?lang=${language}`, { cache: 'no-store' })
      .then(response => response.json())
      .then(data => { if (active && data.success && Array.isArray(data.researchers)) setResearchers(data.researchers); })
      .catch(() => { if (active) setResearchers([]); });
    return () => { active = false; };
  }, [language]);
  const researchData = [...langData.items, ...cmsProjects];
  const categories = langData.filters.categories;
  const types = langData.filters.types;
  const t = (globalData as any)[language].buttons;

  const [currentCategory, setCurrentCategory] = useState(categories[0]);
  const [currentType, setCurrentType] = useState(types[0]);
  const [selectedItem, setSelectedItem] = useState<ResearchItem | null>(null);

  const filtered = researchData.filter((item: any) => {
    const catMatch = currentCategory === categories[0] || item.category === currentCategory;
    const typeMatch = currentType === types[0] || item.type === currentType;
    return catMatch && typeMatch;
  });

  return (
    <>
      <SEO
        title="Research Wing | Economic Policy, Data Science & AI Research"
        description="FRPD's Research Wing conducts multidisciplinary research across macroeconomics, digital trade, public health policy, artificial intelligence, and fiscal federalism."
        keywords="Research Wing, Economic Policy Research, Econometrics, Monetary Policy, Health Economics, Data Science Research, Public Governance"
        canonicalUrl="/pages/research-wing"
      />
      {/* Page Header */}
      <section className="bg-brand-dark py-20 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute inset-0 bg-gradient-to-r from-brand-accent to-transparent"></div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <h1 className="text-3xl md:text-5xl font-heading font-bold text-white mb-6 animate__animated animate__fadeInDown">{langData.header.title}</h1>
          <p className="text-gray-400 max-w-2xl mx-auto text-lg leading-relaxed animate__animated animate__fadeInUp">
            {langData.header.summary}
          </p>
        </div>
      </section>

      {/* Filter Section */}
      <section className="py-6 bg-white border-b border-gray-200 transition-all duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-wrap justify-center gap-2">
            {categories.map((cat: string) => (
              <button
                key={cat}
                onClick={() => setCurrentCategory(cat)}
                className={`category-btn px-6 py-2 rounded-full border font-medium shadow-sm transition-all ${
                  currentCategory === cat
                    ? 'bg-brand-accent text-white border-brand-accent shadow-md'
                    : 'border-gray-200 bg-white text-brand-dark hover:border-brand-accent'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap justify-center gap-4 border-t border-gray-100 pt-6">
            {types.map((t: string) => (
              <button
                key={t}
                onClick={() => setCurrentType(t)}
                className={`text-sm font-bold uppercase tracking-widest pb-1 transition-all ${
                  currentType === t
                    ? 'text-brand-accent border-b-2 border-brand-accent'
                    : 'text-brand-dark/50 hover:text-brand-accent hover:border-b-2 hover:border-brand-accent/30'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Research Grid */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
            {filtered.length === 0 ? (
              <div className="col-span-full py-20 text-center text-gray-400">
                {language === 'ar' ? 'لم يتم العثور على مقالات بحثية للفلاتر المختارة.' : 
                 language === 'fr' ? 'Aucun article de recherche trouvé pour les filtres sélectionnés.' :
                 language === 'de' ? 'Keine Forschungsartikel für die ausgewählten Filter gefunden.' :
                 language === 'zh' ? '未找到所选筛选条件的研究文章。' :
                 'No research articles found for the selected filters.'}
              </div>
            ) : (
              filtered.map((item: any) => (
                <CardResearch
                  key={item.id}
                  id={item.id}
                  image={item.image}
                  title={item.title}
                  type={item.type}
                  date={item.date}
                  category={item.category}
                  onOpenModal={(id: string) => {
                    const found = researchData.find((r: any) => r.id === id);
                    if (found) setSelectedItem(found);
                  }}
                />
              ))
            )}
          </div>
        </div>
      </section>

      {researchers.length > 0 && (
        <section className="bg-slate-50 py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-10 text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">FRPD</span>
              <h2 className="mt-2 text-3xl font-bold text-slate-900">{language === 'ar' ? 'فريق البحث' : language === 'fr' ? 'Notre équipe de recherche' : language === 'de' ? 'Unser Forschungsteam' : language === 'zh' ? '研究团队' : 'Our Research Team'}</h2>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {researchers.map((person, index) => (
                <article key={`${person.full_name}-${index}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {person.photo_url && <img src={person.photo_url} alt={person.full_name} loading="lazy" className="h-64 w-full object-cover" />}
                  <div className="p-5">
                    <h3 className="text-xl font-bold text-slate-900">{person.full_name}</h3>
                    {person.designation && <p className="mt-1 text-sm font-semibold text-brand-accent">{person.designation}</p>}
                    {person.qualification && <p className="mt-2 text-sm text-slate-600">{person.qualification}</p>}
                    {person.institution && <p className="mt-1 text-sm text-slate-500">{person.institution}</p>}
                    {person.expertise && <p className="mt-3 text-sm text-slate-600">{person.expertise}</p>}
                    {person.biography && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{person.biography}</p>}
                    <div className="mt-4 flex gap-4 text-sm font-semibold">
                      {person.linkedin_url && <a href={person.linkedin_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">LinkedIn</a>}
                      {person.website_url && <a href={person.website_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">Website</a>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
      {selectedItem && <ModalResearch item={selectedItem} onClose={() => setSelectedItem(null)} />}
    </>
  );
}
