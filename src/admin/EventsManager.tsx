import { useCallback, useEffect, useState } from 'react';
import './events-manager.css';

type Language = 'en' | 'ar' | 'fr' | 'de' | 'zh';
type Translation = { title: string; description: string };
type EventRecord = {
  id: number; slug: string; event_type: string | null; start_date: string | null;
  end_date: string | null; location: string | null; registration_url: string | null;
  featured_media_id: number | null; speaker: string | null; event_time: string | null;
  registration_deadline: string | null; fee: string | null; contact_email: string | null;
  status: 'draft' | 'published' | 'archived'; title: string; translations?: Partial<Record<Language, Translation>>;
};
const languages: { code: Language; label: string }[] = [
  { code: 'en', label: 'English' }, { code: 'ar', label: 'Arabic' },
  { code: 'fr', label: 'French' }, { code: 'de', label: 'German' }, { code: 'zh', label: 'Chinese' },
];
const emptyTranslations = (): Record<Language, Translation> => ({
  en: { title: '', description: '' }, ar: { title: '', description: '' },
  fr: { title: '', description: '' }, de: { title: '', description: '' },
  zh: { title: '', description: '' },
});
const blankForm = () => ({
  id: 0, slug: '', event_type: 'Workshop', start_date: '', end_date: '', location: '',
  registration_url: '', featured_media_id: '', speaker: '', event_time: '',
  registration_deadline: '', fee: '', contact_email: '', status: 'draft' as EventRecord['status'],
  translations: emptyTranslations(),
});
type FormState = ReturnType<typeof blankForm>;

export default function EventsManager({ csrfToken }: { csrfToken: string }) {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [form, setForm] = useState<FormState>(blankForm);
  const [editing, setEditing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const perPage = 10;

  const loadEvents = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      if (search.trim()) params.set('q', search.trim());
      if (status) params.set('status', status);
      const response = await fetch(`/api/events/index.php?${params}`, { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to load events.');
      setEvents(data.events || []); setTotal(Number(data.pagination?.total || 0));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load events.'); }
    finally { setLoading(false); }
  }, [page, search, status]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }
  function updateTranslation(key: keyof Translation, value: string) {
    setForm(current => ({ ...current, translations: {
      ...current.translations, [language]: { ...current.translations[language], [key]: value },
    }}));
  }
  function openNew() { setForm(blankForm()); setEditing(false); setShowForm(true); setMessage(''); setError(''); setLanguage('en'); }
  async function openEdit(id: number) {
    setError(''); setMessage('');
    try {
      const response = await fetch(`/api/events/index.php?id=${id}`, { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to open event.');
      const e: EventRecord = data.event;
      const translations = emptyTranslations();
      (Object.keys(e.translations || {}) as Language[]).forEach(code => {
        translations[code] = { ...translations[code], ...e.translations?.[code] };
      });
      setForm({
        id: e.id, slug: e.slug || '', event_type: e.event_type || 'Workshop',
        start_date: e.start_date?.replace(' ', 'T').slice(0,16) || '',
        end_date: e.end_date?.replace(' ', 'T').slice(0,16) || '',
        location: e.location || '', registration_url: e.registration_url || '',
        featured_media_id: e.featured_media_id ? String(e.featured_media_id) : '',
        speaker: e.speaker || '', event_time: e.event_time || '',
        registration_deadline: e.registration_deadline || '', fee: e.fee || '',
        contact_email: e.contact_email || '', status: e.status, translations,
      });
      setEditing(true); setShowForm(true); setLanguage('en');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to open event.'); }
  }
  async function saveEvent(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    const payload = {
      ...form, start_date: form.start_date || null, end_date: form.end_date || null,
      featured_media_id: form.featured_media_id || null,
      registration_deadline: form.registration_deadline || null,
    };
    try {
      const response = await fetch('/api/events/index.php', {
        method: editing ? 'PUT' : 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to save event.');
      setMessage(data.message || 'Event saved successfully.');
      setShowForm(false); setForm(blankForm()); await loadEvents();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save event.'); }
    finally { setSaving(false); }
  }
  async function deleteEvent(id: number) {
    if (!window.confirm('Delete this event permanently? This action cannot be undone.')) return;
    setError(''); setMessage('');
    try {
      const response = await fetch(`/api/events/index.php?id=${id}`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRF-Token': csrfToken } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Unable to delete event.');
      setMessage(data.message || 'Event deleted.'); await loadEvents();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete event.'); }
  }
  const totalPages = Math.max(1, Math.ceil(total / perPage));

  return <section className="events-manager">
    <div className="events-manager-heading">
      <div><span className="events-eyebrow">FRPD CONTENT MANAGEMENT</span><h2>Events & Workshops</h2>
        <p>Create and manage workshops, seminars, conferences, webinars and institutional events.</p></div>
      {!showForm && <button className="events-primary-btn" onClick={openNew} type="button">＋ Add New Event</button>}
    </div>
    {message && <div className="events-notice success" role="status">{message}</div>}
    {error && <div className="events-notice error" role="alert">{error}</div>}
    {showForm ? <form className="events-editor" onSubmit={saveEvent}>
      <div className="events-editor-title"><div><h3>{editing ? 'Edit Event' : 'Create Event'}</h3><p>Complete event details and add translations where available.</p></div>
        <button type="button" className="events-secondary-btn" onClick={() => setShowForm(false)}>Back to events</button></div>
      <div className="events-form-grid">
        <label>Event type<select value={form.event_type} onChange={e=>update('event_type',e.target.value)}>
          {['Workshop','Seminar','Conference','Webinar','Roundtable','Training','Other'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Status<select value={form.status} onChange={e=>update('status',e.target.value as FormState['status'])}>
          <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
        <label>URL slug<input value={form.slug} onChange={e=>update('slug',e.target.value)} placeholder="event-title-slug"/></label>
        <label>Location / Venue<input value={form.location} onChange={e=>update('location',e.target.value)} placeholder="City, venue or online"/></label>
        <label>Start date & time<input type="datetime-local" value={form.start_date} onChange={e=>update('start_date',e.target.value)}/></label>
        <label>End date & time<input type="datetime-local" value={form.end_date} onChange={e=>update('end_date',e.target.value)}/></label>
        <label>Event time / timezone<input value={form.event_time} onChange={e=>update('event_time',e.target.value)} placeholder="e.g. 10:00 AM PKT"/></label>
        <label>Speaker / Facilitator<input value={form.speaker} onChange={e=>update('speaker',e.target.value)}/></label>
        <label>Registration deadline<input type="date" value={form.registration_deadline} onChange={e=>update('registration_deadline',e.target.value)}/></label>
        <label>Fee<input value={form.fee} onChange={e=>update('fee',e.target.value)} placeholder="Free / Paid / Fee details"/></label>
        <label>Registration URL<input type="url" value={form.registration_url} onChange={e=>update('registration_url',e.target.value)} placeholder="https://..."/></label>
        <label>Contact email<input type="email" value={form.contact_email} onChange={e=>update('contact_email',e.target.value)}/></label>
        <label>Featured image media ID<input type="number" min="1" value={form.featured_media_id} onChange={e=>update('featured_media_id',e.target.value)} placeholder="Select an image from Media Library"/></label>
      </div>
      <div className="events-translation-panel">
        <div className="events-language-tabs">{languages.map(l=><button type="button" key={l.code} className={language===l.code?'active':''} onClick={()=>setLanguage(l.code)}>{l.label}</button>)}</div>
        <label>Event title ({language.toUpperCase()})<input required={language==='en'} dir={language==='ar'?'rtl':'auto'} value={form.translations[language].title} onChange={e=>updateTranslation('title',e.target.value)} placeholder="Enter event title"/></label>
        <label>Description<textarea rows={7} dir={language==='ar'?'rtl':'auto'} value={form.translations[language].description} onChange={e=>updateTranslation('description',e.target.value)} placeholder="Describe the event, objectives and participation details"/></label>
      </div>
      <div className="events-editor-actions"><button type="button" className="events-secondary-btn" onClick={()=>setShowForm(false)}>Cancel</button><button className="events-primary-btn" disabled={saving}>{saving?'Saving…':editing?'Update Event':'Save Event'}</button></div>
    </form> : <>
      <div className="events-toolbar">
        <input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="Search event title, slug or location…"/>
        <select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select>
        <span>{total} event{total===1?'':'s'}</span>
      </div>
      <div className="events-table-wrap"><table className="events-table"><thead><tr><th>Event</th><th>Type</th><th>Date</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{loading?<tr><td colSpan={6} className="events-empty">Loading events…</td></tr>:events.length===0?<tr><td colSpan={6} className="events-empty">No events found. Add your first event to get started.</td></tr>:events.map(e=><tr key={e.id}>
          <td><strong>{e.title || 'Untitled event'}</strong><small>{e.slug}</small></td><td>{e.event_type || '—'}</td>
          <td>{e.start_date ? new Date(e.start_date.replace(' ','T')).toLocaleString() : '—'}</td><td>{e.location || '—'}</td>
          <td><span className={`events-status ${e.status}`}>{e.status}</span></td>
          <td><div className="events-row-actions"><button type="button" onClick={()=>openEdit(e.id)}>Edit</button><button type="button" className="danger" onClick={()=>deleteEvent(e.id)}>Delete</button></div></td>
        </tr>)}</tbody></table></div>
      <div className="events-pagination"><span>Page {page} of {totalPages}</span><div><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={page>=totalPages} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
    </>}
  </section>;
}
