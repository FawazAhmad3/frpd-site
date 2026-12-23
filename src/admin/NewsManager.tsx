
import React, { useCallback, useEffect, useState } from 'react';
import './news-manager.css';


// Basic rich-text editor using the browser's built-in editing commands.
// The public article page separately sanitizes the saved HTML before rendering it.
interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  languageCode: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ value, onChange, languageCode }) => {
  const editorRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.innerHTML !== value) {
      editor.innerHTML = value || '';
    }
  }, [value]);

  const runCommand = (command: string, commandValue?: string) => {
    const editor = editorRef.current;
    if (!editor) return;

    editor.focus();
    document.execCommand(command, false, commandValue);
    onChange(editor.innerHTML);
  };

  const insertLink = () => {
    const enteredUrl = window.prompt('Enter the link URL (https://...)');
    if (!enteredUrl) return;

    try {
      const parsed = new URL(enteredUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        window.alert('Only HTTP and HTTPS links are allowed.');
        return;
      }
      runCommand('createLink', parsed.href);
    } catch {
      window.alert('Please enter a valid web address.');
    }
  };

  return (
    <div className="news-rich-editor">
      <div className="news-rich-toolbar" role="toolbar" aria-label="Article formatting">
        <button type="button" onClick={() => runCommand('bold')} title="Bold"><strong>B</strong></button>
        <button type="button" onClick={() => runCommand('italic')} title="Italic"><em>I</em></button>
        <button type="button" onClick={() => runCommand('underline')} title="Underline"><u>U</u></button>
        <span className="news-toolbar-divider" />
        <button type="button" onClick={() => runCommand('formatBlock', 'h2')} title="Heading 2">H2</button>
        <button type="button" onClick={() => runCommand('formatBlock', 'h3')} title="Heading 3">H3</button>
        <button type="button" onClick={() => runCommand('formatBlock', 'p')} title="Paragraph">P</button>
        <span className="news-toolbar-divider" />
        <button type="button" onClick={() => runCommand('insertUnorderedList')} title="Bulleted list">• List</button>
        <button type="button" onClick={() => runCommand('insertOrderedList')} title="Numbered list">1. List</button>
        <button type="button" onClick={insertLink} title="Insert link">Link</button>
        <span className="news-toolbar-divider" />
        <button type="button" onClick={() => runCommand('removeFormat')} title="Remove formatting">Clear format</button>
        <button type="button" onClick={() => runCommand('undo')} title="Undo">↶</button>
        <button type="button" onClick={() => runCommand('redo')} title="Redo">↷</button>
      </div>
      <div
        ref={editorRef}
        className="news-rich-content"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`Full news content (${languageCode})`}
        aria-multiline="true"
        dir={languageCode === 'ar' ? 'rtl' : 'auto'}
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        onBlur={(event) => onChange(event.currentTarget.innerHTML)}
      />
      <small className="news-rich-help">Format headings, paragraphs, emphasis, lists and links. Avoid pasting scripts or embedded code.</small>
    </div>
  );
};

// Supported languages and categories must match the News API.
const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'ar', name: 'Arabic' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'zh', name: 'Chinese' },
];

const CATEGORIES = [
  { value: 'announcement', label: 'Institutional Announcements' },
  { value: 'research_update', label: 'Research Updates' },
  { value: 'press_release', label: 'Press Releases' },
  { value: 'media_coverage', label: 'Media Coverage' },
  { value: 'achievement', label: 'Achievements and Highlights' },
];

const API_URL = '/api/news/';

type NewsStatus = 'draft' | 'published' | 'archived';

interface Translation {
  title: string;
  summary: string;
  content: string;
  seo_title: string;
  seo_description: string;
}

interface NewsItem {
  id: number;
  category: string;
  slug: string;
  published_at: string | null;
  featured_media_id?: number | null;
  status: NewsStatus;
  title: string;
  translations?: Record<string, Translation>;
}

type TranslationMap = Record<string, Translation>;

interface NewsForm {
  category: string;
  slug: string;
  published_at: string;
  featured_media_id: number | null;
  status: NewsStatus;
  translations: TranslationMap;
}

// Start with empty fields for every supported language.
const emptyTranslations = (): TranslationMap =>
  Object.fromEntries(
    LANGUAGES.map(({ code }) => [
      code,
      {
        title: '',
        summary: '',
        content: '',
        seo_title: '',
        seo_description: '',
      },
    ])
  );

const emptyForm = (): NewsForm => ({
  category: 'announcement',
  slug: '',
  published_at: '',
  featured_media_id: null,
  status: 'draft',
  translations: emptyTranslations(),
});

// Convert database dates into the format required by datetime-local inputs.
const toDateTimeLocal = (value?: string | null): string => {
  if (!value) return '';

  const date = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return '';

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const formatDate = (value?: string | null): string => {
  if (!value) return 'Not scheduled';

  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
};

const NewsManager: React.FC = () => {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [form, setForm] = useState<NewsForm>(emptyForm());
  const [editingId, setEditingId] = useState<number | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Read the CSRF token from the existing authentication endpoint.
  // The API remains responsible for checking the user's actual permissions.
  const getCsrfToken = async (): Promise<string> => {
    const response = await fetch('/api/auth/csrf.php', {
      credentials: 'include',
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Unable to obtain the security token.');
    }

    const token = data.csrf_token || data.csrfToken || data.token;

    if (!token) {
      throw new Error('The security token was not returned by the server.');
    }

    return token;
  };

  // Load news records using the API's supported search and filter parameters.
  const loadNews = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams();

      if (search.trim()) params.set('q', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (statusFilter) params.set('status', statusFilter);

      params.set('page', '1');
      params.set('per_page', '100');

      const response = await fetch(`${API_URL}?${params.toString()}`, {
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to load news records.');
      }

      setNews(Array.isArray(data.news) ? data.news : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, statusFilter]);

  useEffect(() => {
    loadNews();
  }, [loadNews]);

  // Update one field in the main news record.
  const updateFormField = (field: keyof NewsForm, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
  };

  // Update a field belonging to one language without changing other translations.
  const updateTranslation = (
    language: string,
    field: keyof Translation,
    value: string
  ) => {
    setForm((previous) => ({
      ...previous,
      translations: {
        ...previous.translations,
        [language]: {
          ...previous.translations[language],
          [field]: value,
        },
      },
    }));
  };

  const resetEditor = () => {
    setForm(emptyForm());
    setEditingId(null);
    setError('');
    setSuccess('');
  };

  // Retrieve a complete record, including all available translations, for editing.
  const editNews = async (id: number) => {
    setError('');
    setSuccess('');

    try {
      const response = await fetch(`${API_URL}?id=${id}`, {
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.news) {
        throw new Error(data.message || 'Unable to load this news item.');
      }

      const item = data.news;
      const translations = emptyTranslations();

      Object.entries(item.translations || {}).forEach(([language, value]) => {
        if (translations[language]) {
          translations[language] = {
            ...translations[language],
            ...(value as Partial<Translation>),
          };
        }
      });

      setForm({
        category: item.category || 'announcement',
        slug: item.slug || '',
        published_at: toDateTimeLocal(item.published_at),
        featured_media_id: item.featured_media_id
          ? Number(item.featured_media_id)
          : null,
        status: item.status || 'draft',
        translations,
      });

      setEditingId(Number(item.id));
      setSuccess('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open this news item.');
    }
  };

  // Upload a featured image only after the News record has been saved and has an ID.
  const uploadFeaturedImage = async (file?: File) => {
    if (!file) return;

    if (!editingId) {
      setError('Save the News item first. You can upload its featured image immediately afterwards.');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setError('Please choose a JPG, PNG, or WebP image.');
      return;
    }

    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      setError('The image must be larger than 0 bytes and no larger than 5 MB.');
      return;
    }

    setError('');
    setSuccess('');
    setImageUploading(true);

    try {
      const csrfToken = await getCsrfToken();
      const uploadData = new FormData();
      uploadData.append('news_id', String(editingId));
      uploadData.append('file', file);

      // Let the browser set the multipart Content-Type boundary automatically.
      const response = await fetch('/api/news/media.php', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrfToken },
        body: uploadData,
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.media?.id) {
        throw new Error(data.message || 'Unable to upload the featured image.');
      }

      setForm((previous) => ({
        ...previous,
        featured_media_id: Number(data.media.id),
      }));
      setSuccess('Featured image uploaded successfully.');
      await loadNews();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected image upload error occurred.');
    } finally {
      setImageUploading(false);
    }
  };

  // Validate the required English title before sending data to the server.
  const saveNews = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!form.translations.en.title.trim()) {
      setError('Please enter the English news title.');
      return;
    }

    setSaving(true);

    try {
      const csrfToken = await getCsrfToken();

      const payload = {
        ...(editingId ? { id: editingId } : {}),
        category: form.category,
        slug: form.slug.trim(),
        published_at: form.published_at
          ? form.published_at.replace('T', ' ') + ':00'
          : null,
        featured_media_id: form.featured_media_id,
        status: form.status,
        translations: form.translations,
      };

      const response = await fetch(API_URL, {
        method: editingId ? 'PUT' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to save the news item.');
      }

      // Keep the editor open so a newly created News item can receive its featured image.
      const wasEditing = editingId !== null;
      const savedNewsId = Number(data.news?.id || editingId || 0);

      if (!wasEditing && savedNewsId > 0) {
        setEditingId(savedNewsId);
      }

      setSuccess(wasEditing
        ? 'News item updated successfully.'
        : 'News item created successfully. You can now upload its featured image.');
      await loadNews();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setSaving(false);
    }
  };

  // Ask for confirmation before deletion; the API checks news.delete permission.
  const deleteNews = async (id: number) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this news item? This action cannot be undone.'
    );

    if (!confirmed) return;

    setError('');
    setSuccess('');

    try {
      const csrfToken = await getCsrfToken();

      // The DELETE API reads the record ID from the query string ($_GET['id']).
      // Send it there so the backend can identify the selected news record.
      const response = await fetch(`${API_URL}?id=${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to delete this news item.');
      }

      // Clear the editor if the currently edited record was deleted.
if (editingId === id) resetEditor();
setSuccess('News item deleted successfully.');
await loadNews();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete this news item.');
    }
  };

  const categoryLabel = (value: string) =>
    CATEGORIES.find((item) => item.value === value)?.label || value;

  return (
    <section className="news-manager">
      <div className="news-toolbar">
        <div>
          <h2>News &amp; Media Centre</h2>
          <p>Manage institutional news, research updates, press releases and media coverage.</p>
        </div>

        <button
          type="button"
          className="news-primary"
          onClick={() => {
            resetEditor();
            setSuccess('');
          }}
        >
          + Add News
        </button>
      </div>

      {error && <div className="news-alert news-error">{error}</div>}
      {success && <div className="news-alert news-success">{success}</div>}

      <div className="news-filters">
        <input
          type="search"
          placeholder="Search news by title, summary or slug..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>

        <button type="button" className="news-secondary" onClick={loadNews}>
          Refresh
        </button>
      </div>

      <form className="news-form" onSubmit={saveNews}>
        <div className="news-form-heading">
          <div>
            <h3>{editingId ? `Edit News #${editingId}` : 'Create News Item'}</h3>
            <p>Enter the main details and add translations in the language sections below.</p>
          </div>

          <button type="button" className="news-close" onClick={resetEditor}>
            Clear
          </button>
        </div>

        <div className="news-form-grid">
          <label>
            News Category
            <select
              value={form.category}
              onChange={(event) => updateFormField('category', event.target.value)}
              required
            >
              {CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>

          <label>
            Publication Status
            <select
              value={form.status}
              onChange={(event) => updateFormField('status', event.target.value)}
              required
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>

          <label>
            URL Slug
            <input
              type="text"
              placeholder="Example: frpd-research-announcement"
              value={form.slug}
              onChange={(event) => updateFormField('slug', event.target.value)}
            />
            <small>Leave blank to generate a slug from the first available title.</small>
          </label>

          <label>
            Publication Date and Time
            <input
              type="datetime-local"
              value={form.published_at}
              onChange={(event) => updateFormField('published_at', event.target.value)}
            />
          </label>
        </div>

        <section className="news-image-panel" aria-labelledby="news-featured-image-heading">
          <div className="news-image-heading">
            <div>
              <h3 id="news-featured-image-heading">Featured Image</h3>
              <p>Upload a JPG, PNG, or WebP image. Maximum size: 5 MB.</p>
            </div>
            {!editingId && (
              <span className="news-image-hint">Save the News item before uploading an image.</span>
            )}
          </div>

          {form.featured_media_id ? (
            <div className="news-image-preview">
              <img
                src={`/api/news/media-file.php?id=${form.featured_media_id}`}
                alt="News featured image preview"
              />
              <div className="news-image-actions">
                <label className={`news-secondary news-file-label ${(!editingId || imageUploading) ? 'is-disabled' : ''}`}>
                  {imageUploading ? 'Uploading...' : 'Replace Image'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={!editingId || imageUploading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      void uploadFeaturedImage(file);
                      event.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="news-secondary news-image-remove"
                  disabled={!editingId || imageUploading}
                  onClick={() => {
                    setForm((previous) => ({ ...previous, featured_media_id: null }));
                    setSuccess('Image removal selected. Click Update News to save this change.');
                  }}
                >
                  Remove Image
                </button>
              </div>
            </div>
          ) : (
            <label className={`news-image-upload ${(!editingId || imageUploading) ? 'is-disabled' : ''}`}>
              <span>{imageUploading ? 'Uploading image...' : 'Choose Featured Image'}</span>
              <small>
                {editingId
                  ? 'Select an image from your computer.'
                  : 'Save this News item first to enable image upload.'}
              </small>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={!editingId || imageUploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  void uploadFeaturedImage(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
          )}
        </section>

        <div className="news-language-list">
          <h3>News Content and Translations</h3>

          {LANGUAGES.map((language) => {
            const translation = form.translations[language.code];

            return (
              <details
                className="news-language"
                key={language.code}
                open={language.code === 'en'}
              >
                <summary>
                  {language.name}
                  {language.code === 'en' && <span className="news-required">Required</span>}
                  {translation.title.trim() && <span className="news-complete">Title added</span>}
                </summary>

                <div className="news-form-grid">
                  <label className="news-full">
                    News Title {language.code === 'en' ? '(Required)' : '(Optional)'}
                    <input
                      type="text"
                      maxLength={255}
                      value={translation.title}
                      onChange={(event) =>
                        updateTranslation(language.code, 'title', event.target.value)
                      }
                      required={language.code === 'en'}
                      dir={language.code === 'ar' ? 'rtl' : 'auto'}
                    />
                  </label>

                  <label className="news-full">
                    Short Summary
                    <textarea
                      rows={3}
                      value={translation.summary}
                      onChange={(event) =>
                        updateTranslation(language.code, 'summary', event.target.value)
                      }
                      dir={language.code === 'ar' ? 'rtl' : 'auto'}
                    />
                  </label>

                  <div className="news-full">
                    <label className="news-editor-label">Full News Content</label>
                    <RichTextEditor
                      value={translation.content}
                      languageCode={language.code}
                      onChange={(value) =>
                        updateTranslation(language.code, 'content', value)
                      }
                    />
                  </div>

                  <label>
                    SEO Title
                    <input
                      type="text"
                      maxLength={255}
                      value={translation.seo_title}
                      onChange={(event) =>
                        updateTranslation(language.code, 'seo_title', event.target.value)
                      }
                    />
                  </label>

                  <label>
                    SEO Description
                    <textarea
                      rows={3}
                      value={translation.seo_description}
                      onChange={(event) =>
                        updateTranslation(language.code, 'seo_description', event.target.value)
                      }
                    />
                  </label>
                </div>
              </details>
            );
          })}
        </div>

        <div className="news-form-actions">
          <button type="button" className="news-secondary" onClick={resetEditor}>
            Clear Form
          </button>

          <button type="submit" className="news-primary" disabled={saving}>
            {saving ? 'Saving...' : editingId ? 'Update News' : 'Save News'}
          </button>
        </div>
      </form>

      <div className="news-table-wrap">
        <table className="news-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>News Title</th>
              <th>Category</th>
              <th>Publication Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="news-empty">Loading news records...</td></tr>
            ) : news.length === 0 ? (
              <tr><td colSpan={6} className="news-empty">No news records found.</td></tr>
            ) : (
              news.map((item) => (
                <tr key={item.id}>
                  <td>{item.id}</td>
                  <td>
                    <strong>{item.title || 'Untitled news'}</strong>
                    <small>{item.slug}</small>
                  </td>
                  <td>{categoryLabel(item.category)}</td>
                  <td>{formatDate(item.published_at)}</td>
                  <td>
                    <span className={`news-status news-${item.status}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="news-actions">
                    <button type="button" className="news-link" onClick={() => editNews(item.id)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="news-link news-danger"
                      onClick={() => deleteNews(item.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default NewsManager;
