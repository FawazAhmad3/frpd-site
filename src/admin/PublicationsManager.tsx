import { useCallback, useEffect, useMemo, useState } from 'react';
import './publications.css';

type Language = { code: string; name: string; is_rtl: number };
type Category = { id: number; category_key: string; name: string };
type Translation = { title: string; description: string; content: string; seo_title: string; seo_description: string };
type Publication = {
  id: number; slug: string; author: string | null; publication_date: string | null;
  status: 'draft' | 'published' | 'archived'; category_key?: string;
  category_name?: string; title?: string; cover_media_id?: number | null;
  document_media_id?: number | null; translations?: Record<string, Translation>;
};
type Props = { csrfToken: string; user: { id: number; role: string } };
const emptyTranslation = (): Translation => ({ title: '', description: '', content: '', seo_title: '', seo_description: '' });
const blankForm = () => ({
  id: 0, category_id: '', slug: '', author: '', publication_date: '', doi: '', isbn: '',
  status: 'draft' as 'draft' | 'published' | 'archived',
  coverMediaId: null as number | null, documentMediaId: null as number | null,
  translations: {} as Record<string, Translation>,
});
const mediaUrl = (id: number | null) => id ? `/api/publications/media-file.php?id=${id}` : '';

export default function PublicationsManager({ csrfToken, user }: Props) {
  const [items, setItems] = useState<Publication[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [form, setForm] = useState(blankForm);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [fileInputVersion, setFileInputVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canPublish = ['Super Administrator', 'Administrator', 'Editor'].includes(user.role);
  const canDelete = ['Super Administrator', 'Administrator'].includes(user.role);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter) params.set('status', statusFilter);
      const response = await fetch('/api/publications/?' + params.toString(), { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to load publications.');
      setItems(data.publications || []); setCategories(data.categories || []); setLanguages(data.languages || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load publications.'); }
    finally { setLoading(false); }
  }, [query, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const clearSelectedFiles = () => {
    setCoverFile(null); setDocumentFile(null);
    setFileInputVersion(version => version + 1);
  };

  const updateTranslation = (language: string, field: keyof Translation, value: string) => {
    setForm(current => ({
      ...current,
      translations: { ...current.translations, [language]: { ...(current.translations[language] || emptyTranslation()), [field]: value } },
    }));
  };

  const openNew = () => {
    setForm({ ...blankForm(), category_id: categories[0] ? String(categories[0].id) : '' });
    clearSelectedFiles(); setEditing(false); setFormOpen(true); setError(''); setNotice('');
  };

  const openEdit = async (id: number) => {
    setError(''); setNotice('');
    try {
      const response = await fetch('/api/publications/?id=' + id, { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to open publication.');
      const p = data.publication;
      setForm({
        ...blankForm(),
        id: p.id, category_id: String(p.category_id), slug: p.slug || '', author: p.author || '',
        publication_date: p.publication_date || '', doi: p.doi || '', isbn: p.isbn || '',
        status: p.status, coverMediaId: p.cover_media_id ? Number(p.cover_media_id) : null,
        documentMediaId: p.document_media_id ? Number(p.document_media_id) : null,
        translations: p.translations || {},
      });
      clearSelectedFiles(); setEditing(true); setFormOpen(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to open publication.'); }
  };

  const uploadMedia = async (publicationId: number, mediaType: 'cover' | 'document', file: File) => {
    const body = new FormData();
    body.append('publication_id', String(publicationId));
    body.append('media_type', mediaType);
    body.append('file', file);
    const response = await fetch('/api/publications/media.php', {
      method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': csrfToken }, body,
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || `Unable to upload ${mediaType === 'cover' ? 'cover image' : 'PDF document'}.`);
    }
    return Number(data.media.id);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    const translations = Object.fromEntries(Object.entries(form.translations).filter(([, t]) => t.title.trim()));
    if (!translations.en?.title?.trim()) {
      setError('Please enter the English title. Other language translations are optional.');
      setSaving(false); return;
    }
    try {
      const { coverMediaId: _coverMediaId, documentMediaId: _documentMediaId, ...publicationFields } = form;
      const payload = { ...publicationFields, category_id: Number(form.category_id), translations };
      const response = await fetch('/api/publications/', {
        method: editing ? 'PUT' : 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to save publication.');

      const savedId = Number(data.publication?.id || form.id);
      if (!savedId) throw new Error('The publication was saved, but its ID was not returned. Reopen it before uploading media.');
      setForm(current => ({ ...current, id: savedId }));
      setEditing(true);

      let nextCoverId = form.coverMediaId;
      let nextDocumentId = form.documentMediaId;
      if (coverFile) nextCoverId = await uploadMedia(savedId, 'cover', coverFile);
      if (documentFile) nextDocumentId = await uploadMedia(savedId, 'document', documentFile);

      setForm(current => ({ ...current, id: savedId, coverMediaId: nextCoverId, documentMediaId: nextDocumentId }));
      const uploadedAny = Boolean(coverFile || documentFile);
      clearSelectedFiles();
      setNotice(uploadedAny ? 'Publication saved and selected media uploaded successfully.' : (data.message || 'Publication saved.'));
      setForm(blankForm()); setEditing(false); setFormOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save publication.');
    } finally { setSaving(false); }
  };

  const remove = async (id: number) => {
    if (!window.confirm('Delete this publication permanently? Its translations will also be deleted.')) return;
    setError(''); setNotice('');
    try {
      const response = await fetch('/api/publications/?id=' + id, {
        method: 'DELETE', credentials: 'include', headers: { 'X-CSRF-Token': csrfToken },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to delete publication.');
      setNotice(data.message || 'Publication deleted.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete publication.'); }
  };

  const visibleLanguages = useMemo(() => languages.length ? languages : [
    { code: 'en', name: 'English', is_rtl: 0 }, { code: 'ar', name: 'Arabic', is_rtl: 1 },
    { code: 'fr', name: 'French', is_rtl: 0 }, { code: 'de', name: 'German', is_rtl: 0 },
    { code: 'zh', name: 'Chinese', is_rtl: 0 },
  ], [languages]);

  return <section className="pub-manager">
    <div className="pub-toolbar">
      <div><h2>Publications</h2><p>Manage blogs, reports, articles, policy briefs, magazines and books.</p></div>
      <button className="pub-primary" type="button" onClick={openNew}>+ Add Publication</button>
    </div>
    {error && <div className="pub-alert pub-error" role="alert">{error}</div>}
    {notice && <div className="pub-alert pub-success" role="status">{notice}</div>}
    <div className="pub-filters">
      <input aria-label="Search publications" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search title, author or slug..." />
      <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
        <option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
      </select>
      <button type="button" className="pub-secondary" onClick={() => { setQuery(''); setStatusFilter(''); }}>Clear filters</button>
    </div>

    {formOpen && <form className="pub-form" onSubmit={save}>
      <div className="pub-form-heading">
        <div><h3>{editing ? 'Edit Publication' : 'Add New Publication'}</h3><p>English title is required. Other languages are optional.</p></div>
        <button type="button" className="pub-close" onClick={() => setFormOpen(false)}>Close</button>
      </div>
      <div className="pub-form-grid">
        <label>Category<select required value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
          <option value="">Select category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label>Publication status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as typeof form.status })}>
          <option value="draft">Draft</option>{canPublish && <option value="published">Published</option>}<option value="archived">Archived</option>
        </select></label>
        <label>Slug (optional)<input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} placeholder="generated-from-title-if-empty" /></label>
        <label>Author<input value={form.author} onChange={e => setForm({ ...form, author: e.target.value })} /></label>
        <label>Publication date<input type="date" value={form.publication_date} onChange={e => setForm({ ...form, publication_date: e.target.value })} /></label>
        <label>DOI<input value={form.doi} onChange={e => setForm({ ...form, doi: e.target.value })} /></label>
        <label>ISBN<input value={form.isbn} onChange={e => setForm({ ...form, isbn: e.target.value })} /></label>
      </div>

      <div className="pub-media-section">
        <h4>Publication media</h4>
        <p>Save the publication and upload selected files automatically. Selecting a new file replaces the current file for this publication.</p>
        <div className="pub-form-grid">
          <div className="pub-media-field">
            <label htmlFor="publication-cover-file">Cover image (JPG, PNG or WebP; maximum 5 MB)</label>
            {form.coverMediaId && <div className="pub-media-current">
              <a href={mediaUrl(form.coverMediaId)} target="_blank" rel="noreferrer">View current cover image</a>
              <img src={mediaUrl(form.coverMediaId)} alt="Current publication cover" loading="eager"
                style={{ display: 'block', maxWidth: '150px', maxHeight: '190px', objectFit: 'contain', marginTop: '8px' }} />
            </div>}
            <input key={`cover-${fileInputVersion}`} id="publication-cover-file" type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={e => setCoverFile(e.target.files?.[0] || null)} />
            {coverFile && <small>Selected: {coverFile.name}</small>}
          </div>
          <div className="pub-media-field">
            <label htmlFor="publication-document-file">PDF document (maximum 20 MB)</label>
            {form.documentMediaId && <div className="pub-media-current">
              <a href={mediaUrl(form.documentMediaId)} target="_blank" rel="noreferrer">Open current PDF document</a>
            </div>}
            <input key={`document-${fileInputVersion}`} id="publication-document-file" type="file"
              accept=".pdf,application/pdf" onChange={e => setDocumentFile(e.target.files?.[0] || null)} />
            {documentFile && <small>Selected: {documentFile.name}</small>}
          </div>
        </div>
        {!form.id && <p className="pub-media-help">You may select files now. The publication will be saved first, then the files will be uploaded automatically.</p>}
      </div>

      <div className="pub-language-list">{visibleLanguages.map(language => {
        const t = form.translations[language.code] || emptyTranslation();
        return <details className="pub-language" key={language.code} open={language.code === 'en'}>
          <summary>{language.name} {language.code === 'en' ? '(Required)' : '(Optional)'}</summary>
          <div className="pub-form-grid">
            <label>Title {language.code === 'en' ? '*' : ''}<input dir={language.is_rtl ? 'rtl' : 'auto'} value={t.title}
              onChange={e => updateTranslation(language.code, 'title', e.target.value)} required={language.code === 'en'} /></label>
            <label>SEO title<input dir={language.is_rtl ? 'rtl' : 'auto'} value={t.seo_title}
              onChange={e => updateTranslation(language.code, 'seo_title', e.target.value)} /></label>
            <label className="pub-full">Short description<textarea dir={language.is_rtl ? 'rtl' : 'auto'} rows={2} value={t.description}
              onChange={e => updateTranslation(language.code, 'description', e.target.value)} /></label>
            <label className="pub-full">Full content<textarea dir={language.is_rtl ? 'rtl' : 'auto'} rows={5} value={t.content}
              onChange={e => updateTranslation(language.code, 'content', e.target.value)} /></label>
            <label className="pub-full">SEO description<textarea dir={language.is_rtl ? 'rtl' : 'auto'} rows={2} value={t.seo_description}
              onChange={e => updateTranslation(language.code, 'seo_description', e.target.value)} /></label>
          </div>
        </details>;
      })}</div>
      <div className="pub-form-actions">
        <button type="button" className="pub-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
        <button type="submit" className="pub-primary" disabled={saving}>
          {saving ? 'Saving and uploading...' : form.status === 'published' ? 'Save & Publish' : 'Save Publication'}
        </button>
      </div>
    </form>}

    <div className="pub-table-wrap"><table className="pub-table">
      <thead><tr><th>Title</th><th>Category</th><th>Author</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{loading ? <tr><td colSpan={5}>Loading publications...</td></tr> :
        items.length === 0 ? <tr><td colSpan={5}>No publications found. Use “Add Publication” to create the first record.</td></tr> :
        items.map(item => <tr key={item.id}>
          <td><strong>{item.title || '(Untitled)'}</strong><small>{item.slug}</small></td>
          <td>{item.category_name || item.category_key}</td><td>{item.author || '—'}</td>
          <td><span className={'pub-status pub-' + item.status}>{item.status}</span></td>
          <td className="pub-actions"><button type="button" className="pub-link" onClick={() => openEdit(item.id)}>Edit</button>
            {canDelete && <button type="button" className="pub-link pub-danger" onClick={() => remove(item.id)}>Delete</button>}</td>
        </tr>)}</tbody>
    </table></div>
  </section>;
}
