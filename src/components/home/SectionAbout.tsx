interface Props {
  title: string;
  summary: string;
}

export default function SectionAbout({ title, summary }: Props) {
  return (
    <section className="relative py-8 md:py-10 bg-[#f8fafc] overflow-hidden">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-10">
        <div className="text-center max-w-4xl mx-auto">
          {/* Brand Accent */}
          <div className="w-16 h-1 bg-[#c75e2b] rounded-full mx-auto mb-6" />

          {/* Heading */}
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-bold text-brand-dark tracking-tight mb-6">
            {title}
          </h2>

          {/* Introduction */}
          <p className="text-base sm:text-lg md:text-xl text-gray-600 leading-8 md:leading-9 font-normal">
            {summary}
          </p>
        </div>
      </div>
    </section>
  );
}
