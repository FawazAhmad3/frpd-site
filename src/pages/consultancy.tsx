import { useEffect, useState } from 'react';
import SectionProgramCategory from '../components/programs/SectionProgramCategory';
import paData from '../data/policy-advisory.json';
import { useLanguage } from '../context/LanguageContext';
import SEO from '../components/shared/SEO';

type ConsultancyProject = {id:number;title:string;category:string|null;client_name:string|null;summary:string;services:string;outcomes:string;featured_image:string|null;public_report:string|null;currency:string;contract_value:string|null;start_date:string|null;end_date:string|null};
export default function Consultancy() {
  const { language } = useLanguage();
  const [projects,setProjects] = useState<ConsultancyProject[]>([]);
  useEffect(() => {
    let active=true;
    fetch(`/api/consultancy/public.php?lang=${language}`, {cache:'no-store'})
      .then(r=>r.json()).then(d=>{if(active&&d.success)setProjects(d.projects||[]);})
      .catch(()=>{});
    return ()=>{active=false;};
  },[language]);
  const data = (paData as any)[language] || paData.en;

  const badgeLabel = language === 'ar' ? 'الخدمات الاستشارية' : 
                     language === 'fr' ? 'Services de conseil' : 
                     language === 'de' ? 'Beratungsdienste' : 
                     language === 'zh' ? '咨询服务' : 'Advisory Services';

  return (
    <main className="flex-grow">
      <SEO
        title="Policy Advisory & Strategic Consultancy Services"
        description="FRPD delivers strategic policy advisory, macroeconomic reform consulting, digital transformation strategy, AI governance frameworks, and institutional development services."
        keywords="Policy Advisory, Strategic Consultancy, Economic Reform Consulting, Digital Transformation, AI Governance Frameworks, Public Sector Advisory"
        canonicalUrl="/pages/consultancy"
      />
      {/* Page Header */}
      <section className="bg-brand-dark py-20 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-0 left-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')]"></div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <span className="inline-block px-4 py-1.5 bg-brand-accent/20 text-brand-accent text-[10px] font-bold uppercase tracking-[0.2em] rounded-full mb-4">
            {badgeLabel}
          </span>
          <h1 className="text-4xl md:text-5xl font-heading font-bold text-white mb-4">{data.hero.title}</h1>
          <p className="text-gray-400 max-w-2xl mx-auto text-lg leading-relaxed">{data.hero.description}</p>
        </div>
      </section>

      {/* Service Categories */}
      {(data.categories || []).map((cat: any) => (
        <SectionProgramCategory
          key={cat.id}
          id={cat.id}
          title={cat.title}
          icon={cat.icon}
          colorClass={cat.colorClass}
          bgClass={cat.bgClass}
          programs={cat.programs}
        />
      ))}
      {projects.length > 0 && <section className="bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 text-center"><span className="text-xs font-bold uppercase tracking-widest text-brand-accent">FRPD Portfolio</span><h2 className="mt-2 text-3xl font-bold text-slate-900">Consultancy Projects & Assignments</h2><p className="mt-2 text-slate-600">Selected consultancy engagements and public deliverables.</p></div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {projects.map(project=><article key={project.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {project.featured_image && <img src={project.featured_image} alt="" loading="lazy" className="h-48 w-full object-cover"/>}
              <div className="p-5"><div className="text-xs font-semibold uppercase tracking-wide text-brand-accent">{project.category||'Consultancy'}</div><h3 className="mt-2 text-xl font-bold text-slate-900">{project.title}</h3>{project.client_name&&<p className="mt-1 text-sm text-slate-500">Client: {project.client_name}</p>}{project.summary&&<p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{project.summary}</p>}{project.services&&<p className="mt-3 whitespace-pre-line text-sm text-slate-600"><strong>Services:</strong> {project.services}</p>}{project.public_report&&<a href={project.public_report} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">View public report (PDF)</a>}</div>
            </article>)}
          </div>
        </div>
      </section>}
    </main>
  );
}
