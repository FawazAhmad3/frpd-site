import { useEffect, useState } from "react";
type L = "en" | "ar" | "fr" | "de" | "zh";
type T = { full_name: string; biography: string };
type P = {
  id: number;
  slug: string;
  designation: string | null;
  institution: string | null;
  qualification: string | null;
  expertise: string | null;
  linkedin_url: string | null;
  website_url: string | null;
  photo_url: string | null;
  cv_file: string | null;
  display_order: number;
  status: string;
  full_name: string;
  translations?: Partial<Record<L, T>>;
};
const langs: { code: L; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ar", label: "Arabic" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "zh", label: "Chinese" },
];
const blankT = (): Record<L, T> => ({
  en: { full_name: "", biography: "" },
  ar: { full_name: "", biography: "" },
  fr: { full_name: "", biography: "" },
  de: { full_name: "", biography: "" },
  zh: { full_name: "", biography: "" },
});
const blank = () => ({
  id: 0,
  slug: "",
  designation: "",
  institution: "",
  qualification: "",
  expertise: "",
  linkedin_url: "",
  website_url: "",
  photo_url: "",
  cv_file: "",
  display_order: "0",
  status: "draft",
  translations: blankT(),
});
type F = ReturnType<typeof blank>;
export default function ResearchTeamManager({
  csrfToken,
}: {
  csrfToken: string;
}) {
  const [items, setItems] = useState<P[]>([]);
  const [form, setForm] = useState<F>(blank);
  const [edit, setEdit] = useState(false);
  const [lang, setLang] = useState<L>("en");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const headers = {
    "Content-Type": "application/json",
    "X-CSRF-Token": csrfToken,
  };
  async function load() {
    try {
      const r = await fetch("/api/research-team/index.php", {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Unable to load team");
      setItems(d.researchers || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load team");
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function start(x: P) {
    setError("");
    setMsg("");
    try {
      const r = await fetch("/api/research-team/index.php?id=" + x.id, {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok || !d.success || !d.researcher)
        throw Error(d.message || "Unable to load researcher details");
      const p = d.researcher as P;
      const tr = blankT();
      Object.entries(p.translations || {}).forEach(([k, v]) => {
        if (v && k in tr)
          tr[k as L] = {
            full_name: v.full_name || "",
            biography: v.biography || "",
          };
      });
      setForm({
        ...blank(),
        id: p.id,
        slug: p.slug,
        designation: p.designation || "",
        institution: p.institution || "",
        qualification: p.qualification || "",
        expertise: p.expertise || "",
        linkedin_url: p.linkedin_url || "",
        website_url: p.website_url || "",
        photo_url: p.photo_url || "",
        cv_file: p.cv_file || "",
        display_order: String(p.display_order || 0),
        status: p.status,
        translations: tr,
      });
      setEdit(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to load researcher details",
      );
    }
  }
  async function uploadFile(file: File, kind: "photo" | "cv") {
    setUpload(kind);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      const r = await fetch("/api/research-team/upload.php", {
        method: "POST",
        credentials: "include",
        headers: { "X-CSRF-Token": csrfToken },
        body: fd,
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Upload failed");
      setForm((v) => ({
        ...v,
        [kind === "photo" ? "photo_url" : "cv_file"]:
          kind === "photo" ? d.url : d.file,
      }));
      setMsg(
        kind === "photo" ? "Photograph uploaded." : "CV uploaded securely.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUpload("");
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const r = await fetch("/api/research-team/index.php", {
        method: edit ? "PUT" : "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          ...form,
          display_order: Number(form.display_order || 0),
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Save failed");
      setMsg(d.message);
      setForm(blank());
      setEdit(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: number) {
    if (!confirm("Delete this researcher profile?")) return;
    try {
      const r = await fetch("/api/research-team/index.php?id=" + id, {
        method: "DELETE",
        credentials: "include",
        headers: { "X-CSRF-Token": csrfToken },
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Delete failed");
      setMsg(d.message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }
  const t = form.translations[lang];
  const upd = (k: keyof T, v: string) =>
    setForm({
      ...form,
      translations: { ...form.translations, [lang]: { ...t, [k]: v } },
    });
  const field = (k: keyof Omit<F, "id" | "translations">, label: string) => (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      <input
        value={String(form[k] || "")}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        className="mt-1 w-full rounded-lg border p-2 font-normal"
      />
    </label>
  );
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800">
          Research Team Management
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Manage researcher profiles, photographs, qualifications, expertise and
          CVs.
        </p>
      </div>
      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">
          {error}
        </div>
      )}
      {msg && (
        <div
          role="status"
          className="rounded-lg bg-green-50 p-3 text-green-700"
        >
          {msg}
        </div>
      )}
      <form
        onSubmit={save}
        className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm"
      >
        <div className="flex justify-between">
          <h3 className="text-lg font-bold">
            {edit ? "Edit researcher" : "Add researcher"}
          </h3>
          <button
            type="button"
            onClick={() => {
              setForm(blank());
              setEdit(false);
            }}
            className="text-sm text-slate-500"
          >
            Clear form
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {field("slug", "URL slug")}
          {field("designation", "Designation")}
          {field("institution", "Institution")}
          {field("qualification", "Academic qualifications")}
          {field("expertise", "Research interests / expertise")}
          {field("linkedin_url", "LinkedIn URL")}
          {field("website_url", "Professional website URL")}
          {field("display_order", "Display order")}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Researcher photograph (JPG, PNG, WebP; max 10 MB)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!!upload}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadFile(f, "photo");
                e.currentTarget.value = "";
              }}
              className="mt-1 block w-full rounded-lg border p-2 font-normal"
            />
            {upload === "photo" && <span>Uploading…</span>}
            {form.photo_url && (
              <img
                src={form.photo_url}
                alt="Researcher preview"
                className="mt-2 h-24 w-24 rounded-xl object-cover"
              />
            )}
          </label>
          <label className="text-sm font-semibold">
            CV (PDF; max 10 MB; private to authenticated administrators)
            <input
              type="file"
              accept="application/pdf"
              disabled={!!upload}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadFile(f, "cv");
                e.currentTarget.value = "";
              }}
              className="mt-1 block w-full rounded-lg border p-2 font-normal"
            />
            {upload === "cv" && <span>Uploading…</span>}
            {form.cv_file && (
              <a
                href={form.cv_file}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-xs font-semibold text-blue-700 underline"
              >
                Open / download uploaded CV (admin login required)
              </a>
            )}
          </label>
        </div>
        <div className="flex gap-2 border-b pb-2">
          {langs.map((x) => (
            <button
              type="button"
              key={x.code}
              onClick={() => setLang(x.code)}
              className={`rounded-full px-3 py-1 text-sm ${lang === x.code ? "bg-slate-800 text-white" : "bg-slate-100"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Full name ({lang.toUpperCase()})
            <input
              required={lang === "en"}
              value={t.full_name}
              onChange={(e) => upd("full_name", e.target.value)}
              className="mt-1 w-full rounded-lg border p-2 font-normal"
            />
          </label>
          <label className="text-sm font-semibold">
            Biography
            <textarea
              rows={4}
              value={t.biography}
              onChange={(e) => upd("biography", e.target.value)}
              className="mt-1 w-full rounded-lg border p-2 font-normal"
            />
          </label>
        </div>
        <label className="block text-sm font-semibold">
          Publication status
          <select
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            className="mt-1 w-full rounded-lg border p-2"
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button
          disabled={busy || !!upload}
          className="rounded-lg bg-slate-900 px-5 py-2 font-semibold text-white"
        >
          {busy ? "Saving…" : edit ? "Update profile" : "Save profile"}
        </button>
      </form>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h3 className="mb-4 text-lg font-bold">
          Research team ({items.length})
        </h3>
        {items.length === 0 ? (
          <p className="text-slate-500">No researcher profiles yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Researcher</th>
                  <th className="p-2">Designation</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x.id} className="border-b">
                    <td className="p-2 font-semibold">{x.full_name}</td>
                    <td className="p-2">{x.designation || "—"}</td>
                    <td className="p-2">{x.status}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => start(x)}
                        className="mr-3 text-blue-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(x.id)}
                        className="text-red-700"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
