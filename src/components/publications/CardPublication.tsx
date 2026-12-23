
interface Props {
  id: string;
  title: string;
  author: string;
  date: string;
  type: string;
  typeClass: string;
  description: string;
  thumbnail?: string;
  downloadUrl?: string;
  onOpenModal?: (id: string) => void;
}

export default function CardPublication({
  id,
  title,
  author,
  date,
  type,
  typeClass,
  description,
  thumbnail,
  downloadUrl,
  onOpenModal
}: Props) {
  const handleOpen = () => {
    if (onOpenModal) {
      onOpenModal(id);
      return;
    }

    if (downloadUrl) {
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      aria-label={`View publication: ${title}`}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleOpen();
        }
      }}
      className="bg-white rounded-2xl shadow-sm border border-gray-100 hover:shadow-xl transition-all duration-300 p-4 flex flex-col h-full group animate__animated animate__fadeInUp cursor-pointer"
    >
      <div className="relative overflow-hidden rounded-xl mb-5 border border-gray-50">
        {thumbnail ? (
        <img
  src={thumbnail}
  alt={title}
  loading="eager"
  decoding="async"
  className="block w-full aspect-[3/4] object-cover group-hover:scale-105 transition-transform duration-700"
/>
        ) : (
          <div className="w-full aspect-[3/4] bg-gradient-to-br from-slate-100 via-white to-slate-200 flex flex-col items-center justify-center text-center p-6">
            <div className="text-brand-dark font-heading font-bold text-3xl tracking-wider">
              FRPD
            </div>
            <div className="w-14 h-1 bg-brand-accent my-4"></div>
            <div className="text-gray-500 text-xs font-semibold uppercase tracking-[0.2em]">
              Research & Publications
            </div>
          </div>
        )}

        {downloadUrl && (
          <div className="absolute top-3 right-3 bg-red-600 text-white text-xs font-bold px-3 py-2 rounded-lg shadow-md">
            <i className="fa-solid fa-file-pdf mr-2"></i>
            PDF Available
          </div>
        )}
      </div>

      <div className="px-2 flex flex-col flex-grow">
        <h3 className={`font-bold text-brand-dark leading-tight mb-6 min-h-[3.5rem] group-hover:text-brand-accent transition-colors ${title.length > 60 ? 'text-lg line-clamp-3' : 'text-xl line-clamp-2'}`}>
          {title}
        </h3>

        <div className="space-y-4 mb-2 mt-auto">
          <div className="flex items-center gap-4 text-base text-gray-600">
            <i className="fa-solid fa-users text-red-600 w-5 text-center text-lg"></i>
            <span className="font-medium leading-snug">{author}</span>
          </div>

          <div className="flex items-center gap-4 text-base text-gray-600">
            <i className="fa-regular fa-bookmark text-red-600 w-5 text-center text-lg"></i>
            <span>{type}</span>
          </div>

          <div className="flex items-center gap-4 text-base text-gray-600">
            <i className="fa-regular fa-calendar text-red-600 w-5 text-center text-lg"></i>
            <span>{date}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
