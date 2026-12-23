import { useCallback, useEffect, useState } from 'react';
import './media-library.css';

interface MediaPublication {
  id: number;
  slug: string;
  status: 'draft' | 'published' | 'archived';
  media_role: 'cover' | 'document';
}

interface MediaItem {
  id: number;
  original_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by: number | null;
  created_at: string;
  visibility: 'public' | 'private';
  width: number | null;
  height: number | null;
  alt_text: string | null;
  uploader_name: string | null;
  type: 'image' | 'pdf';
  url: string;
  publications: MediaPublication[];
}

interface MediaLibraryResponse {
  success: boolean;
  message?: string;
  items: MediaItem[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(value: string): string {
  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function MediaLibrary() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'all' | 'image' | 'pdf'>('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<MediaLibraryResponse['pagination']>({
    page: 1,
    per_page: 24,
    total: 0,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);

  // Load the current page from the authenticated, read-only Media Library API.
  const loadMedia = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        search,
        type,
        page: String(page),
        per_page: '24',
      });

      const response = await fetch(`/api/media-library/index.php?${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await response.json() as MediaLibraryResponse;

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to load the media library.');
      }

      setItems(data.items || []);
      setPagination(data.pagination);
    } catch (err) {
      setItems([]);
      setError(err instanceof Error ? err.message : 'Unable to load the media library.');
    } finally {
      setLoading(false);
    }
  }, [search, type, page]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia, refreshKey]);

  // Close the preview with Escape while it is open.
  useEffect(() => {
    if (!selectedMedia) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedMedia(null);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMedia]);

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  function updateType(value: 'all' | 'image' | 'pdf') {
    setType(value);
    setPage(1);
  }

  // Preview endpoint requires an authenticated user with media.view permission.
  // It serves records directly from cms_media, including files not yet attached to a publication.
  function getPreviewUrl(item: MediaItem): string {
    return `/api/media-library/preview.php?id=${encodeURIComponent(String(item.id))}`;
  }

  return (
    <section className="media-library">
      <div className="media-library-heading">
        <div>
          <span className="cms-eyebrow">FRPD CONTENT MANAGEMENT</span>
          <h2>Media Library</h2>
          <p>Browse images and PDF documents already stored in your FRPD CMS.</p>
        </div>
        <button
          type="button"
          className="media-refresh-button"
          onClick={() => setRefreshKey(value => value + 1)}
          disabled={loading}
        >
          {loading ? 'Loading...' : 'Refresh library'}
        </button>
      </div>

      <div className="media-library-toolbar">
        <label className="media-search">
          <span>Search files</span>
          <input
            type="search"
            value={search}
            onChange={event => updateSearch(event.target.value)}
            placeholder="Search by filename..."
          />
        </label>

        <label className="media-filter">
          <span>File type</span>
          <select
            value={type}
            onChange={event => updateType(event.target.value as 'all' | 'image' | 'pdf')}
          >
            <option value="all">All files</option>
            <option value="image">Images</option>
            <option value="pdf">PDF documents</option>
          </select>
        </label>

        <div className="media-total">
          <strong>{pagination.total}</strong>
          <span>files found</span>
        </div>
      </div>

      {error && (
        <div className="media-state media-error" role="alert">
          <strong>Media Library could not be loaded</strong>
          <p>{error}</p>
          <button type="button" onClick={() => setRefreshKey(value => value + 1)}>
            Try again
          </button>
        </div>
      )}

      {loading && !error && <div className="media-state">Loading your media files...</div>}

      {!loading && !error && items.length === 0 && (
        <div className="media-state">
          <strong>No media files found</strong>
          <p>Try another search term or select a different file type.</p>
        </div>
      )}

      {!error && items.length > 0 && (
        <>
          <div className="media-grid">
            {items.map(item => (
              <article className="media-card" key={item.id}>
                <button
                  type="button"
                  className="media-preview media-preview-button"
                  onClick={() => setSelectedMedia(item)}
                  aria-label={`Preview ${item.original_name}`}
                >
                  {item.type === 'image' ? (
                    <img
                      src={item.url}
                      alt={item.alt_text || item.original_name}
                      loading="lazy"
                      onError={event => {
                        // Keep a visible fallback if the thumbnail delivery URL is unavailable.
                        event.currentTarget.style.display = 'none';
                        event.currentTarget.parentElement?.classList.add('media-preview-unavailable');
                      }}
                    />
                  ) : (
                    <div className="media-pdf-preview" aria-label="PDF document">
                      <span className="media-pdf-mark">PDF</span>
                      <span>Click to preview</span>
                    </div>
                  )}
                  <span className="media-open-hint">Open preview</span>
                </button>

                <div className="media-card-body">
                  <div className="media-card-title" title={item.original_name}>
                    {item.original_name}
                  </div>
                  <div className="media-card-meta">
                    <span>{item.type === 'image' ? 'Image' : 'PDF document'}</span>
                    <span>{formatFileSize(item.file_size)}</span>
                  </div>

                  <div className="media-card-details">
                    <span>Uploaded: {formatDate(item.created_at)}</span>
                    <span>By: {item.uploader_name || 'Unknown'}</span>
                    <span>Visibility: {item.visibility}</span>
                    {item.width && item.height && (
                      <span>Dimensions: {item.width} × {item.height} px</span>
                    )}
                  </div>

                  {item.publications.length > 0 ? (
                    <div className="media-publication-list">
                      <strong>Used in publication</strong>
                      {item.publications.map(publication => (
                        <span key={`${publication.id}-${publication.media_role}`}>
                          #{publication.id} · {publication.media_role} · {publication.status}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="media-unattached">Not attached to a publication</div>
                  )}

                  <div className="media-card-id">Media ID: {item.id}</div>
                </div>
              </article>
            ))}
          </div>

          <div className="media-pagination">
            <span>
              Page {pagination.page} of {Math.max(pagination.total_pages, 1)}
            </span>
            <div>
              <button
                type="button"
                onClick={() => setPage(value => Math.max(1, value - 1))}
                disabled={page <= 1 || loading}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage(value => Math.min(pagination.total_pages, value + 1))}
                disabled={page >= pagination.total_pages || loading}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      <p className="media-library-note">
        This version is read-only. It does not upload, edit, move or delete media files.
      </p>

      {selectedMedia && (
        <div
          className="media-modal-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setSelectedMedia(null);
          }}
        >
          <section
            className="media-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="media-modal-title"
          >
            <div className="media-modal-header">
              <div>
                <span className="cms-eyebrow">MEDIA PREVIEW</span>
                <h3 id="media-modal-title">{selectedMedia.original_name}</h3>
              </div>
              <button
                type="button"
                className="media-modal-close"
                onClick={() => setSelectedMedia(null)}
                aria-label="Close preview"
              >
                ×
              </button>
            </div>

            <div className="media-modal-content">
              {selectedMedia.type === 'image' ? (
                <img
                  className="media-modal-image"
                  src={getPreviewUrl(selectedMedia)}
                  alt={selectedMedia.alt_text || selectedMedia.original_name}
                />
              ) : (
                <iframe
                  className="media-modal-pdf"
                  src={getPreviewUrl(selectedMedia)}
                  title={`PDF preview: ${selectedMedia.original_name}`}
                />
              )}
            </div>

            <div className="media-modal-footer">
              <span>{formatFileSize(selectedMedia.file_size)}</span>
              <span>{formatDate(selectedMedia.created_at)}</span>
              <span>Media ID: {selectedMedia.id}</span>
              <a href={getPreviewUrl(selectedMedia)} target="_blank" rel="noreferrer">
                Open in new tab
              </a>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
