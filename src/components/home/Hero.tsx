import { useState, useEffect, useCallback } from "react";
import { useLanguage } from "../../context/LanguageContext";
import globalData from "../../data/global.json";

const slides = [
  {
    src: "/assets/images/01_PNG.png",
    mobileSrc: "/assets/images/01_mobile.jpeg",
    alt: "Economic Growth & Development",
  },
  {
    src: "/assets/images/02_PNG.png",
    mobileSrc: "/assets/images/02_mobile.jpeg",
    alt: "Research Policy and Training",
  },
  {
    src: "/assets/images/03_JPEG.jpeg",
    mobileSrc: "/assets/images/03_mobile.jpeg",
    alt: "Conference",
  },
  {
    src: "/assets/images/04_PNG.png",
    mobileSrc: "/assets/images/04_mobile.jpeg",
    alt: "Professional Capacity Global Research",
  },
];

export default function Hero() {
  const [current, setCurrent] = useState(0);
  const { language } = useLanguage();
  const t = (globalData as any)[language].footer;

  const goTo = useCallback((index: number) => {
    setCurrent(index);
  }, []);

  const next = useCallback(() => {
    setCurrent((prev) => (prev + 1) % slides.length);
  }, []);

  const prev = useCallback(() => {
    setCurrent((prev) => (prev - 1 + slides.length) % slides.length);
  }, []);

  useEffect(() => {
    const interval = setInterval(next, 4000);
    return () => clearInterval(interval);
  }, [next]);

  return (
    <div className="hero-entrance relative w-full pt-4 lg:pt-6">
      <div className="relative w-full h-[480px] sm:h-[520px] md:h-[450px] lg:h-[550px] bg-brand-dark overflow-hidden bg-gray-900 group">
        {slides.map((slide, i) => (
          <picture
            key={i}
            className={`absolute inset-0 w-full h-full transition-all duration-[1500ms] ease-out ${
              i === current ? "opacity-100 scale-100" : "opacity-0 scale-105"
            }`}
          >
            <source media="(max-width: 767px)" srcSet={slide.mobileSrc} />
            <img
              src={slide.src}
              alt={slide.alt}
              className="w-full h-full object-cover"
            />
          </picture>
        ))}

        <div className="absolute inset-0 bg-black/10 z-0 pointer-events-none"></div>

        {/* Navigation */}
        <button
          onClick={prev}
          aria-label="Previous slide"
          className="absolute left-2 md:left-8 top-1/2 -translate-y-1/2 text-gray-800/80 hover:text-black flex items-center justify-center transition-all z-20 hover:scale-110 drop-shadow-md"
        >
          <i className="fas fa-angle-left text-4xl md:text-7xl font-bold"></i>
        </button>
        <button
          onClick={next}
          aria-label="Next slide"
          className="absolute right-2 md:right-8 top-1/2 -translate-y-1/2 text-gray-800/80 hover:text-black flex items-center justify-center transition-all z-20 hover:scale-110 drop-shadow-md"
        >
          <i className="fas fa-angle-right text-4xl md:text-7xl font-bold"></i>
        </button>

        {/* Dots */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex space-x-3 z-20">
          {slides.map((_, i) => (
            <button
              key={i}
              aria-label={`Go to slide ${i + 1}`}
              onClick={() => goTo(i)}
              className={`w-3 h-3 rounded-full transition-all cursor-pointer shadow-lg ${
                i === current ? "bg-white scale-125" : "bg-white/40"
              }`}
            />
          ))}
        </div>
      </div>

      {/* FRPD Brand Ribbon */}
      <div className="w-full bg-[#0f1729] text-center px-4 py-4 md:py-5 border-t-2 border-[#c75e2b]">
        <p className="text-white text-xs md:text-sm font-bold uppercase tracking-[0.18em] mb-1.5">
          Research · Policy · Development
        </p>

        <p className="text-[#e8a17f] text-[10px] md:text-xs font-medium tracking-wide leading-relaxed">
          {t.ribbonText}
        </p>
      </div>
    </div>
  );
}
