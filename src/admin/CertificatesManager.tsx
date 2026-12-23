import { useEffect, useState } from "react";
type C = {
  id: number;
  certificate_no: string;
  recipient_name: string;
  certificate_type: string;
  programme_title: string;
  issue_date: string;
  status: string;
};
type CertificateTemplate = {
  id?: number;
  template_name: string;
  certificate_title: string;
  subtitle: string;
  introduction: string;
  body_text: string;
  primary_color: string;
  accent_color: string;
  border_style: "double" | "solid";
  logo_path: string;
  background_path: string;
  is_active?: number;
  is_archived?: number;
};
const defaultTemplate: CertificateTemplate = {
  template_name: "FRPD Classic",
  certificate_title: "CERTIFICATE",
  subtitle: "CERTIFICATE OF COMPLETION",
  introduction: "This is proudly presented to",
  body_text: "For successfully completing / participating in",
  primary_color: "#1e3a8a",
  accent_color: "#bfdbfe",
  border_style: "double",
  logo_path: "/assets/icons/logo.png",
  background_path: "",
};
// Ready-to-use design presets. Applying a preset changes only the editor draft;
// it does not overwrite a saved template until the administrator clicks Save.
const certificatePresets: CertificateTemplate[] = [
  { ...defaultTemplate, template_name: "FRPD Classic Blue" },
  {
    ...defaultTemplate,
    template_name: "Modern Academic",
    certificate_title: "CERTIFICATE OF ACHIEVEMENT",
    subtitle: "RECOGNITION OF EXCELLENCE",
    primary_color: "#123b5d",
    accent_color: "#38bdf8",
    border_style: "solid",
  },
  {
    ...defaultTemplate,
    template_name: "Green Development",
    certificate_title: "CERTIFICATE",
    subtitle: "TRAINING & PROFESSIONAL DEVELOPMENT",
    primary_color: "#14532d",
    accent_color: "#86efac",
    border_style: "double",
  },
];
type Detail = {
  id: number;
  certificate_no: string;
  verification_token: string;
  verification_url: string;
  recipient_name: string;
  recipient_email: string | null;
  certificate_type: string;
  programme_title: string;
  description: string | null;
  start_date: string | null;
  completion_date: string | null;
  issue_date: string;
  signatory_name: string | null;
  signatory_designation: string | null;
  status: string;
  // Immutable design snapshot captured when this certificate was issued.
  // It preserves the template artwork and wording used at issuance, even if the template changes later.
  template_snapshot?: string | null;
};
type Settings = { signatory_name: string; signatory_designation: string };
const blank = () => ({
  recipient_name: "",
  recipient_email: "",
  certificate_type: "Internship Completion",
  programme_title: "",
  description: "",
  start_date: "",
  completion_date: "",
  issue_date: new Date().toISOString().slice(0, 10),
});
type BulkRecipient = {
  recipient_name: string;
  recipient_email: string;
  rowNumber: number;
  duplicate: boolean;
  error: string;
};

// Parse ordinary CSV files, including quoted values and commas inside quotes.
// Excel users can use Save As -> CSV UTF-8 before importing.
function parseCertificateCsv(text: string): BulkRecipient[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  if (rows.length < 2)
    throw new Error(
      "The CSV file must contain a header and at least one recipient.",
    );

  const headers = rows[0].map((value) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );
  const nameIndex = headers.indexOf("recipient_name");
  const emailIndex = headers.indexOf("recipient_email");
  if (nameIndex < 0)
    throw new Error(
      "CSV header must include recipient_name. recipient_email is optional.",
    );

  const seenNames = new Set<string>();
  const seenEmails = new Set<string>();
  return rows.slice(1).map((values, index) => {
    const name = (values[nameIndex] || "").trim();
    const email = emailIndex >= 0 ? (values[emailIndex] || "").trim() : "";
    const normalizedName = name.toLowerCase().replace(/\s+/g, " ");
    const normalizedEmail = email.toLowerCase();
    const duplicate =
      (normalizedName !== "" && seenNames.has(normalizedName)) ||
      (normalizedEmail !== "" && seenEmails.has(normalizedEmail));
    if (normalizedName) seenNames.add(normalizedName);
    if (normalizedEmail) seenEmails.add(normalizedEmail);
    const error = !name
      ? "Recipient name is required."
      : name.length > 190
        ? "Recipient name exceeds 190 characters."
        : email.length > 190
          ? "Email exceeds 190 characters."
          : email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
            ? "Invalid email address."
            : "";
    return {
      recipient_name: name,
      recipient_email: email,
      rowNumber: index + 2,
      duplicate,
      error,
    };
  });
}

// Display stored ISO dates as DD-MM-YYYY without changing database values or date inputs.
function formatCertificateDate(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
}

// Escape certificate content before inserting it into the batch print document.
function certificateHtmlEscape(value: unknown): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) => entities[char] ?? char,
  );
}

// Build one A4-landscape page from the certificate's saved issuance snapshot.
// This deliberately reads each certificate's own snapshot rather than the current template.
function buildBatchCertificatePage(certificate: Detail): string {
  let design: Partial<CertificateTemplate> = {};
  try {
    design = certificate.template_snapshot
      ? JSON.parse(certificate.template_snapshot)
      : {};
  } catch {
    design = {};
  }
  const primary = design.primary_color || "#1e3a8a";
  const borderStyle = design.border_style === "solid" ? "solid" : "double";
  const logo = design.logo_path || "/assets/icons/logo.png";
  const background = design.background_path || "";
  const verifyUrl = window.location.origin + certificate.verification_url;
  const qr =
    "https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=" +
    encodeURIComponent(verifyUrl);
  const dateRange = [certificate.start_date, certificate.completion_date]
    .filter(Boolean)
    .map((date) => formatCertificateDate(date))
    .join(" — ");
  return `
    <section class="certificate-page">
      <div class="certificate-frame" style="
        border-color:${certificateHtmlEscape(primary)};
        border-style:${borderStyle};
        background-color:#fff;
        background-image:${background ? `url('${certificateHtmlEscape(new URL(background, window.location.origin).href)}')` : "none"};
        background-size:cover;background-position:center;background-repeat:no-repeat;">
        <div class="inner-border"></div>
        <img class="logo" src="${certificateHtmlEscape(new URL(logo, window.location.origin).href)}" alt="FRPD logo">
        <p class="org">FIRM OF RESEARCH, POLICY AND DEVELOPMENT</p>
        <h1 style="color:${certificateHtmlEscape(primary)}">${certificateHtmlEscape(design.certificate_title || "CERTIFICATE")}</h1>
        ${design.subtitle?.trim() ? `<p class="subtitle">${certificateHtmlEscape(design.subtitle.trim())}</p>` : ""}
        <p class="intro">${certificateHtmlEscape(design.introduction || "This is proudly presented to")}</p>
        <h2 style="color:${certificateHtmlEscape(primary)}">${certificateHtmlEscape(certificate.recipient_name)}</h2>
        <p class="body">${certificateHtmlEscape(design.body_text || "For successfully completing / participating in")}</p>
        <h3>${certificateHtmlEscape(certificate.programme_title)}</h3>
        <p class="dates">${certificateHtmlEscape(dateRange)}</p>
        <div class="bottom-row">
          <div class="signature"><div class="signature-line"><img class="signature-mark" src="/assets/certificates/managing-director-signature.webp" alt="Managing Director signature"></div><b>${certificateHtmlEscape(certificate.signatory_name || "Authorized Signatory")}</b><small>${certificateHtmlEscape(certificate.signatory_designation || "FRPD")}</small></div>
          <div class="qr"><img src="${qr}" alt="QR verification"><small>Scan to verify</small><p class="certificate-number">${certificateHtmlEscape(certificate.certificate_no)} · www.frpd.pk</p></div>
          <div class="issued"><b>${certificateHtmlEscape(formatCertificateDate(certificate.issue_date))}</b><small>Date of issue</small></div>
        </div>
      </div>
    </section>`;
}

export default function CertificatesManager({
  csrfToken,
}: {
  csrfToken: string;
}) {
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  // Archived templates remain stored and can be restored; they are hidden from the default list.
  const [showArchivedTemplates, setShowArchivedTemplates] = useState(false);
  // Imported rows are staged for review only in this milestone; no certificate is issued by CSV upload.
  const [bulkRecipients, setBulkRecipients] = useState<BulkRecipient[]>([]);
  const [bulkFileName, setBulkFileName] = useState("");
  const [bulkImportError, setBulkImportError] = useState("");
  const [template, setTemplate] =
    useState<CertificateTemplate>(defaultTemplate);
  const [items, setItems] = useState<C[]>([]),
    // Selected record IDs are used only for PDF export; selection does not alter certificate records.
    [selectedCertificateIds, setSelectedCertificateIds] = useState<number[]>(
      [],
    ),
    [exportIssueDate, setExportIssueDate] = useState(""),
    [form, setForm] = useState(blank),
    [settings, setSettings] = useState<Settings>({
      signatory_name: "",
      signatory_designation: "",
    }),
    [detail, setDetail] = useState<Detail | null>(null),
    [q, setQ] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const headers = {
    "Content-Type": "application/json",
    "X-CSRF-Token": csrfToken,
  };
  async function load() {
    try {
      const r = await fetch(
        "/api/certificates/index.php?q=" + encodeURIComponent(q),
        { credentials: "include", cache: "no-store" },
      );
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to load certificates");
      setItems(d.certificates || []);
      setSettings(
        d.settings || { signatory_name: "", signatory_designation: "" },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load certificates");
    }
  }
  useEffect(() => {
    load();
    loadTemplates();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/index.php", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Issuance failed");
      setMessage("Issued " + d.certificate_no);
      setForm(blank());
      await load();
      await open(d.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Issuance failed");
    } finally {
      setBusy(false);
    }
  }
  async function importRecipientCsv(file?: File) {
    setBulkImportError("");
    setBulkRecipients([]);
    setBulkFileName("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setBulkImportError(
        "Please select a .csv file. Excel workbooks should first be saved as CSV UTF-8.",
      );
      return;
    }
    try {
      const content = await file.text();
      const parsed = parseCertificateCsv(content);
      if (parsed.length > 500) {
        throw new Error(
          "A maximum of 500 recipients can be reviewed in one import.",
        );
      }
      setBulkRecipients(parsed);
      setBulkFileName(file.name);
      setMessage("CSV imported for review. No certificates have been issued.");
    } catch (e) {
      setBulkImportError(
        e instanceof Error ? e.message : "Unable to read CSV file.",
      );
    }
  }

  // Issue only validated CSV rows. The server repeats validation and wraps all inserts in one transaction.
  async function issueBulkCertificates() {
    const eligible = bulkRecipients.filter((r) => !r.error && !r.duplicate);
    if (eligible.length === 0) {
      setError("There are no valid recipients to issue.");
      return;
    }
    if (!form.certificate_type.trim() || !form.programme_title.trim()) {
      setError(
        "Complete the certificate type and programme title in the single-certificate form before bulk issuance.",
      );
      return;
    }
    const confirmed = window.confirm(
      `You are about to issue ${eligible.length} certificates for "${form.programme_title}". Each certificate will receive a unique number, verification token and QR verification link. This action cannot be undone. Continue?`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/bulk-issue.php", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          certificate_type: form.certificate_type,
          programme_title: form.programme_title,
          description: form.description,
          start_date: form.start_date,
          completion_date: form.completion_date,
          issue_date: form.issue_date,
          recipients: eligible.map(({ recipient_name, recipient_email }) => ({
            recipient_name,
            recipient_email,
          })),
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Bulk issuance failed.");
      setMessage(
        `${d.message} All ${d.issued_count} records were committed successfully.`,
      );
      setBulkRecipients([]);
      setBulkFileName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bulk issuance failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/certificates/index.php", {
        method: "PUT",
        credentials: "include",
        headers,
        body: JSON.stringify(settings),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to save signatory");
      setMessage(d.message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  async function open(id: number) {
    try {
      const r = await fetch("/api/certificates/index.php?id=" + id, {
        credentials: "include",
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to open certificate");
      setDetail(d.certificate);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open certificate");
    }
  }
  async function toggle(c: C) {
    const status = c.status === "revoked" ? "valid" : "revoked";
    if (
      !confirm(
        status === "revoked"
          ? "Revoke this certificate?"
          : "Restore this certificate as valid?",
      )
    )
      return;
    try {
      const r = await fetch("/api/certificates/index.php", {
        method: "PATCH",
        credentials: "include",
        headers,
        body: JSON.stringify({ id: c.id, status }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw Error(d.message || "Update failed");
      setMessage(d.message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    }
  }
  // Load saved templates separately from certificate records.
  async function loadTemplates() {
    try {
      const r = await fetch("/api/certificates/templates.php", {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to load templates");
      const loadedTemplates = (d.templates || []).map(
        (item: CertificateTemplate) => ({
          ...item,
          background_path: item.background_path || "",
        }),
      );
      setTemplates(loadedTemplates);
      const active = loadedTemplates.find(
        (item: CertificateTemplate) => Number(item.is_active) === 1,
      );
      if (active) setTemplate(active);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load templates");
    }
  }

  // Save a new template or update the selected existing template.
  async function saveTemplate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/templates.php", {
        method: template.id ? "PUT" : "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(template),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to save template");
      setMessage(d.message || "Template saved.");
      await loadTemplates();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save template");
    } finally {
      setBusy(false);
    }
  }

  // Activating a template changes the design used for future certificates only.
  async function activateTemplate(id: number) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/templates.php", {
        method: "PATCH",
        credentials: "include",
        headers,
        body: JSON.stringify({ action: "activate", id }),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to activate template");
      setMessage(d.message || "Template activated.");
      await loadTemplates();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to activate template");
    } finally {
      setBusy(false);
    }
  }

  // Duplicate a saved design into a new inactive template; artwork paths are copied, not moved.
  async function duplicateTemplate(id: number) {
    const source = templates.find((item) => Number(item.id) === id);
    if (!source) return;
    const suggestedName = `${source.template_name} Copy`;
    const newName = window.prompt(
      "Name for the duplicated template:",
      suggestedName,
    );
    if (!newName || !newName.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/templates.php", {
        method: "PATCH",
        credentials: "include",
        headers,
        body: JSON.stringify({
          action: "duplicate",
          id,
          template_name: newName.trim(),
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to duplicate template");
      setMessage(d.message || "Template duplicated.");
      await loadTemplates();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to duplicate template");
    } finally {
      setBusy(false);
    }
  }

  // Archive hides an unused design from the normal list without deleting its record or artwork.
  async function setTemplateArchived(id: number, archive: boolean) {
    const action = archive ? "archive" : "restore";
    if (
      archive &&
      !window.confirm(
        "Archive this template? It will be retained and can be restored later.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/certificates/templates.php", {
        method: "PATCH",
        credentials: "include",
        headers,
        body: JSON.stringify({ action, id }),
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw Error(d.message || "Unable to update template");
      setMessage(
        d.message || (archive ? "Template archived." : "Template restored."),
      );
      if (Number(template.id) === id && archive)
        setTemplate({ ...defaultTemplate });
      await loadTemplates();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update template");
    } finally {
      setBusy(false);
    }
  }

  // Upload template artwork through the authenticated API; the API validates file type and size.
  async function uploadTemplateImage(file: File, kind: "logo" | "background") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = new FormData();
      data.append("image", file);
      data.append("kind", kind);
      const response = await fetch(
        "/api/certificates/upload-template-image.php",
        {
          method: "POST",
          credentials: "include",
          headers: { "X-CSRF-Token": csrfToken },
          body: data,
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw Error(result.message || "Image upload failed");
      setTemplate((current) => ({
        ...current,
        [kind === "logo" ? "logo_path" : "background_path"]: result.path,
      }));
      setMessage(
        kind === "logo"
          ? "Template logo uploaded."
          : "Background image uploaded.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image upload failed");
    } finally {
      setBusy(false);
    }
  }

  const verificationUrl = detail
    ? window.location.origin + detail.verification_url
    : "";
  const qr = detail
    ? "https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=" +
      encodeURIComponent(verificationUrl)
    : "";

  // Print only the certificate element in a separate window. This avoids printing the admin dashboard.
  // The certificate element includes its saved background image, logo, QR code and text.
  function printCertificate() {
    const certificate = document.getElementById("frpd-certificate-print");

    if (!certificate) {
      setError("Certificate preview not found.");
      return;
    }

    const printWindow = window.open("", "_blank", "width=1200,height=850");

    if (!printWindow) {
      setError("Please allow pop-ups to print the certificate.");
      return;
    }

    const styles = Array.from(
      document.querySelectorAll('link[rel="stylesheet"], style'),
    )
      .map((element) => element.outerHTML)
      .join("\n");

    printWindow.document.open();
    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <title>FRPD Certificate</title>
        ${styles}
        <style>
          @page {
            size: A4 landscape;
            margin: 8mm;
          }

          html, body {
            width: 281mm;
            height: 190mm;
            margin: 0;
            padding: 0;
            overflow: hidden;
            background: white;
          }

          #frpd-certificate-print {
            position: relative !important;
            width: 281mm !important;
            height: 190mm !important;
            max-width: none !important;
            aspect-ratio: auto !important;
            margin: 0 !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        </style>
      </head>
      <body>
        ${certificate.outerHTML}
      </body>
    </html>
  `);
    printWindow.document.close();

    const images = Array.from(printWindow.document.images);

    Promise.all(
      images.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
            } else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          }),
      ),
    ).then(() => {
      printWindow.focus();
      printWindow.print();
    });
  }

  // Open the print window immediately from the click gesture to avoid popup blockers.
  // Each selected certificate is fetched from the authenticated API and rendered from its immutable snapshot.
  async function exportSelectedCertificates() {
    const ids = selectedCertificateIds.slice();
    if (ids.length === 0) {
      setError("Select at least one certificate to export.");
      return;
    }
    const exportWindow = window.open("", "_blank");
    if (!exportWindow) {
      setError("Please allow pop-ups to export certificates.");
      return;
    }
    exportWindow.document.write(
      "<!doctype html><title>Preparing FRPD certificates…</title><p style='font:16px Arial;padding:24px'>Preparing selected certificates…</p>",
    );
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const records = await Promise.all(
        ids.map(async (id) => {
          const response = await fetch(
            "/api/certificates/index.php?id=" + encodeURIComponent(String(id)),
            {
              credentials: "include",
              cache: "no-store",
            },
          );
          const result = await response.json();
          if (!response.ok || !result.success || !result.certificate) {
            throw new Error(
              result.message || "Unable to load certificate #" + id,
            );
          }
          return result.certificate as Detail;
        }),
      );
      const styles = `
        @page { size:A4 landscape; margin:8mm; }
        * { box-sizing:border-box; }
        html,body { margin:0;padding:0;background:#fff;color:#1e293b;font-family:Arial,sans-serif; }
        .certificate-page { width:281mm;height:190mm;page-break-after:always;break-after:page;overflow:hidden; }
        .certificate-page:last-child { page-break-after:auto;break-after:auto; }
        .certificate-frame { position:relative;width:281mm;height:190mm;border:8px double #1e3a8a;padding:9mm 12mm 7mm;text-align:center;overflow:hidden;background-color:#fff;background-size:cover;background-position:center;background-repeat:no-repeat;-webkit-print-color-adjust:exact;print-color-adjust:exact; }
        .inner-border { position:absolute;inset:2mm;border:1px solid #bfdbfe;pointer-events:none; }
        .logo { position:relative;display:block;margin:0 auto 2mm;height:17mm;max-width:55mm;object-fit:contain; }
        .org { position:relative;margin:0;font-size:8pt;font-weight:bold;letter-spacing:3px;color:#1e3a8a; }
        h1 { position:relative;margin:5mm 0 1mm;font-family:Georgia,serif;font-size:25pt; }
        .subtitle { position:relative;margin:2mm 0;font-size:9pt;letter-spacing:2px;text-transform:uppercase;color:#64748b; }
        .intro { position:relative;margin:5mm 0 1mm;font-size:13pt; }
        h2 { position:relative;margin:1mm 0;font-size:23pt; }
        .body { position:relative;margin:3mm 0 1mm;font-size:12pt; }
        h3 { position:relative;margin:1mm 0;font-size:16pt; }
        .dates { position:relative;margin:2mm 0 0;font-size:10pt; }
        .bottom-row { position:absolute;left:12mm;right:12mm;bottom:26mm;display:grid;grid-template-columns:2fr 1fr 2fr;align-items:end;text-align:center; }
        .signature,.issued { width:100%;font-size:10pt;justify-self:center;transform:none; }
        .signature-line { position:relative;height:10mm;width:48mm;max-width:90%;margin:0 auto 2mm;border-bottom:1px solid #475569; }\n        .signature-mark { position:absolute;left:50%;bottom:-1mm;transform:translateX(-50%);width:38mm;height:12mm;max-width:100%;object-fit:contain;object-position:center bottom; }
        .qr { width:100%;font-size:8pt;justify-self:center;transform:translateY(-7mm); }
        .qr img { display:block;width:25mm;height:25mm;object-fit:contain;margin:0 auto 1mm; }
        small { display:block;font-size:8pt;margin-top:1mm; }
        .certificate-number { position:static;margin:1mm 0 0;font-size:6pt;color:#64748b;text-align:center; }
        @media screen { body { padding:8mm; } .certificate-page { margin:0 auto 8mm; } }
      `;
      exportWindow.document.open();
      exportWindow.document.write(
        `<!doctype html><html><head><meta charset="utf-8"><title>FRPD Certificate Batch</title><style>${styles}</style></head><body>${records.map(buildBatchCertificatePage).join("")}</body></html>`,
      );
      exportWindow.document.close();
      const imageElements = Array.from(exportWindow.document.images);
      await Promise.all(
        imageElements.map(
          (img) =>
            new Promise<void>((resolve) => {
              if (img.complete) resolve();
              else {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              }
            }),
        ),
      );
      exportWindow.focus();
      exportWindow.print();
      setMessage(
        `Prepared ${records.length} certificate page(s). In the print dialog, choose “Save as PDF” to create one combined PDF.`,
      );
    } catch (e) {
      exportWindow.close();
      setError(
        e instanceof Error
          ? e.message
          : "Unable to prepare certificate PDF export.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 text-slate-800">
      <div>
        <h2 className="text-2xl font-bold">FRPD Certificate Management</h2>
        <p className="mt-1 text-sm text-slate-500">
          Issue, verify, print and manage certificates issued by FRPD.
        </p>
      </div>
      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div
          role="status"
          className="rounded-lg bg-green-50 p-3 text-green-700"
        >
          {message}
        </div>
      )}
      {/* Template editor: edits reusable design settings, not previously issued records. */}
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h3 className="mb-1 text-lg font-bold">Certificate design templates</h3>
        <p className="mb-4 text-sm text-slate-500">
          Create and activate designs for future certificates. Existing
          certificates keep their saved design.
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="text-sm font-semibold">
            Start from a preset
            <select
              className="ml-2 rounded-lg border p-2 font-normal"
              defaultValue=""
              disabled={busy}
              onChange={(e) => {
                const selected = certificatePresets.find(
                  (preset) => preset.template_name === e.target.value,
                );
                if (selected) setTemplate({ ...selected });
                e.currentTarget.value = "";
              }}
            >
              <option value="">Choose a design preset...</option>
              {certificatePresets.map((preset) => (
                <option key={preset.template_name} value={preset.template_name}>
                  {preset.template_name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="rounded-lg border px-3 py-2 text-sm"
            onClick={() => setTemplate({ ...defaultTemplate })}
          >
            ＋ New template
          </button>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showArchivedTemplates}
              onChange={(e) => setShowArchivedTemplates(e.target.checked)}
            />
            Show archived
          </label>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {templates
            .filter(
              (item) => showArchivedTemplates || Number(item.is_archived) !== 1,
            )
            .map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-1 rounded-lg border p-1"
              >
                <button
                  type="button"
                  onClick={() => setTemplate(item)}
                  className={`rounded-md px-3 py-2 text-sm ${template.id === item.id ? "bg-blue-50 text-blue-900" : ""}`}
                >
                  {item.template_name}
                  {Number(item.is_active) === 1 ? " · Active" : ""}
                  {Number(item.is_archived) === 1 ? " · Archived" : ""}
                </button>
                {Number(item.is_archived) === 1 ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void setTemplateArchived(Number(item.id), false)
                    }
                    className="rounded-md px-2 py-1 text-xs text-blue-800 underline"
                  >
                    Restore
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void duplicateTemplate(Number(item.id))}
                      className="rounded-md px-2 py-1 text-xs text-blue-800 underline"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={busy || Number(item.is_active) === 1}
                      title={
                        Number(item.is_active) === 1
                          ? "Activate another template before archiving this one"
                          : "Archive template"
                      }
                      onClick={() =>
                        void setTemplateArchived(Number(item.id), true)
                      }
                      className="rounded-md px-2 py-1 text-xs text-slate-600 underline disabled:opacity-40"
                    >
                      Archive
                    </button>
                  </>
                )}
              </div>
            ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {(
            [
              ["template_name", "Template name"],
              ["certificate_title", "Main heading"],
              ["subtitle", "Subtitle"],
              ["introduction", "Recipient introduction"],
              ["body_text", "Programme wording"],
              ["logo_path", "Logo image path"],
              ["background_path", "Background image path"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="text-sm font-semibold">
              {label}
              <input
                className="mt-1 w-full rounded-lg border p-2 font-normal"
                value={template[key]}
                onChange={(e) =>
                  setTemplate({ ...template, [key]: e.target.value })
                }
              />
            </label>
          ))}
          <label className="text-sm font-semibold">
            Primary colour
            <input
              type="color"
              className="mt-1 block h-10 w-full rounded border p-1"
              value={template.primary_color}
              onChange={(e) =>
                setTemplate({ ...template, primary_color: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Accent colour
            <input
              type="color"
              className="mt-1 block h-10 w-full rounded border p-1"
              value={template.accent_color}
              onChange={(e) =>
                setTemplate({ ...template, accent_color: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Border style
            <select
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={template.border_style}
              onChange={(e) =>
                setTemplate({
                  ...template,
                  border_style: e.target.value as "double" | "solid",
                })
              }
            >
              <option value="double">Double border</option>
              <option value="solid">Single border</option>
            </select>
          </label>
        </div>
        {/* Direct artwork uploads use a dedicated authenticated endpoint; paths are saved with the template. */}
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Upload logo (PNG, JPG or WEBP; max 5 MB)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadTemplateImage(file, "logo");
                e.currentTarget.value = "";
              }}
            />
          </label>
          <label className="text-sm font-semibold">
            Upload background image (PNG, JPG or WEBP; max 5 MB)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadTemplateImage(file, "background");
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
        {/* Live preview updates immediately as template fields and colours change. */}
        <div className="mt-5 rounded-xl border bg-slate-50 p-4">
          <h4 className="mb-2 text-sm font-bold text-slate-700">
            Live design preview
          </h4>
          <div
            className="relative mx-auto flex min-h-[260px] max-w-3xl flex-col items-center justify-center overflow-hidden border-[7px] p-6 text-center"
            style={{
              borderColor: template.primary_color,
              borderStyle: template.border_style,
              backgroundColor: "#ffffff",
              backgroundImage: template.background_path
                ? `url("${template.background_path}")`
                : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {/* Subtle overlay preserves text readability without hiding the uploaded artwork. */}
            <div className="absolute inset-0 bg-white/10 pointer-events-none" />
            <div className="relative z-10 flex flex-col items-center">
              <img
                src={template.logo_path || "/assets/icons/logo.png"}
                alt="FRPD logo preview"
                className="mb-2 h-14 max-w-36 object-contain"
              />
              <div
                className="text-2xl font-serif font-bold"
                style={{ color: template.primary_color }}
              >
                {template.certificate_title}
              </div>
              {template.subtitle?.trim() ? (
                <p
                  className="mt-2 text-xs font-semibold tracking-widest"
                  style={{ color: template.primary_color }}
                >
                  {template.subtitle.trim()}
                </p>
              ) : null}
              <p className="mt-5 text-sm">{template.introduction}</p>
              <div
                className="mt-1 text-xl font-bold"
                style={{ color: template.primary_color }}
              >
                Recipient Name
              </div>
              <p className="mt-3 text-sm">{template.body_text}</p>

              <div
                className="mt-4 h-1 w-28"
                style={{ backgroundColor: template.accent_color }}
              />
              <div className="mt-2 text-[10px] text-slate-600">
                FRPD · Certificate design preview (sample)
              </div>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={saveTemplate}
            className="rounded-lg bg-blue-900 px-4 py-2 text-white"
          >
            Save template
          </button>
          {template.id && (
            <button
              type="button"
              disabled={busy}
              onClick={() => activateTemplate(template.id!)}
              className="rounded-lg border px-4 py-2"
            >
              Activate for new certificates
            </button>
          )}
        </div>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-lg font-bold">Authorized signatory</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Signatory full name
            <input
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={settings.signatory_name || ""}
              onChange={(e) =>
                setSettings({ ...settings, signatory_name: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Designation
            <input
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={settings.signatory_designation || ""}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  signatory_designation: e.target.value,
                })
              }
            />
          </label>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={saveSettings}
          className="mt-3 rounded-lg bg-blue-900 px-4 py-2 text-white"
        >
          Save signatory details
        </button>
        <p className="mt-2 text-xs text-slate-500">
          These details are saved for future certificates. Existing certificates
          retain the signatory details recorded at issuance.
        </p>
      </section>
      <form
        onSubmit={save}
        className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm"
      >
        <h3 className="text-lg font-bold">Issue a new certificate</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Recipient full name *
            <input
              required
              maxLength={190}
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.recipient_name}
              onChange={(e) =>
                setForm({ ...form, recipient_name: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Recipient email (optional)
            <input
              type="email"
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.recipient_email}
              onChange={(e) =>
                setForm({ ...form, recipient_email: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Certificate type
            <select
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.certificate_type}
              onChange={(e) =>
                setForm({ ...form, certificate_type: e.target.value })
              }
            >
              {[
                "Internship Completion",
                "Research Internship Completion",
                "Training Completion",
                "Workshop Participation",
                "Event Participation",
                "Other",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Programme / training title *
            <input
              required
              maxLength={255}
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.programme_title}
              onChange={(e) =>
                setForm({ ...form, programme_title: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Start date
            <input
              type="date"
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold">
            Completion date
            <input
              type="date"
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.completion_date}
              onChange={(e) =>
                setForm({ ...form, completion_date: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold">
            Issue date
            <input
              type="date"
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.issue_date}
              onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold md:col-span-2">
            Additional details
            <textarea
              rows={3}
              className="mt-1 w-full rounded-lg border p-2 font-normal"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
        </div>
        <button
          disabled={busy}
          className="rounded-lg bg-blue-900 px-5 py-2 font-semibold text-white"
        >
          {busy ? "Processing…" : "Issue certificate"}
        </button>
      </form>
      <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
        <div>
          <h3 className="text-lg font-bold">
            Bulk recipient import – CSV preview
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Import recipient names and optional email addresses. Valid rows can
            be issued together using the certificate type, programme title and
            dates entered in the single-certificate form above. Review the list
            carefully before issuance.
          </p>
        </div>
        <label className="block text-sm font-semibold">
          Select recipient CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            className="mt-2 block w-full rounded-lg border p-2 font-normal"
            onChange={(e) => importRecipientCsv(e.target.files?.[0])}
          />
        </label>
        <p className="text-xs text-slate-500">
          Required header: recipient_name. Optional header: recipient_email.
          Excel users: save the worksheet as CSV UTF-8 first. Maximum 500 rows
          per import.
        </p>
        {bulkImportError && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {bulkImportError}
          </p>
        )}
        {bulkFileName && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="font-semibold">{bulkFileName}</span>
              <span className="text-green-700">
                Valid rows:{" "}
                {bulkRecipients.filter((r) => !r.error && !r.duplicate).length}
              </span>
              <span className="text-red-700">
                Errors: {bulkRecipients.filter((r) => !!r.error).length}
              </span>
              <span className="text-amber-700">
                Duplicates in file:{" "}
                {bulkRecipients.filter((r) => r.duplicate).length}
              </span>
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-100">
                  <tr>
                    <th className="p-2">CSV row</th>
                    <th className="p-2">Recipient</th>
                    <th className="p-2">Email</th>
                    <th className="p-2">Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {bulkRecipients.map((recipient) => (
                    <tr key={recipient.rowNumber} className="border-t">
                      <td className="p-2">{recipient.rowNumber}</td>
                      <td className="p-2">{recipient.recipient_name || "—"}</td>
                      <td className="p-2">
                        {recipient.recipient_email || "—"}
                      </td>
                      <td className="p-2">
                        {recipient.error ? (
                          <span className="text-red-700">
                            {recipient.error}
                          </span>
                        ) : recipient.duplicate ? (
                          <span className="text-amber-700">
                            Duplicate within this file
                          </span>
                        ) : (
                          <span className="text-green-700">
                            Ready for review
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={
                  busy || bulkRecipients.every((r) => !!r.error || r.duplicate)
                }
                className="rounded-lg bg-blue-900 px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                onClick={issueBulkCertificates}
              >
                {busy
                  ? "Issuing batch…"
                  : `Issue ${bulkRecipients.filter((r) => !r.error && !r.duplicate).length} valid certificates`}
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50"
                onClick={() => {
                  setBulkRecipients([]);
                  setBulkFileName("");
                  setBulkImportError("");
                }}
              >
                Clear imported list
              </button>
            </div>
            <p className="text-xs text-amber-700">
              Issuance is permanent. Review the recipient list and certificate
              details above before proceeding. The system commits the batch as
              one database transaction.
            </p>
          </div>
        )}
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium">
            Filter by issue date
            <input
              type="date"
              value={exportIssueDate}
              onChange={(e) => setExportIssueDate(e.target.value)}
              className="ml-2 rounded-lg border p-2 text-sm"
            />
          </label>
          <button
            type="button"
            className="rounded-lg border px-3 py-2 text-sm"
            onClick={() =>
              setSelectedCertificateIds(
                items
                  .filter(
                    (c) => !exportIssueDate || c.issue_date === exportIssueDate,
                  )
                  .map((c) => c.id),
              )
            }
          >
            Select visible
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-2 text-sm"
            onClick={() => setSelectedCertificateIds([])}
          >
            Clear selection
          </button>
          <button
            type="button"
            disabled={busy || selectedCertificateIds.length === 0}
            onClick={exportSelectedCertificates}
            className="rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy
              ? "Preparing PDF…"
              : `Export selected (${selectedCertificateIds.length}) as combined PDF`}
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Select individual certificates below, or filter by issue date and
          select all visible records. The print dialog lets you save the
          selection as one combined PDF.
        </p>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold">
            Issued certificates ({items.length})
          </h3>
          <div className="flex gap-2">
            <input
              aria-label="Search certificates"
              placeholder="Search name, title or number"
              className="rounded-lg border p-2 text-sm"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button
              type="button"
              onClick={load}
              className="rounded-lg border px-3"
            >
              Search
            </button>
          </div>
        </div>
        {items.length === 0 ? (
          <p className="text-slate-500">No certificates found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Select</th>
                  <th className="p-2">Certificate no.</th>
                  <th className="p-2">Recipient</th>
                  <th className="p-2">Programme</th>
                  <th className="p-2">Issue date</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items
                  .filter(
                    (c) => !exportIssueDate || c.issue_date === exportIssueDate,
                  )
                  .map((c) => (
                    <tr className="border-b" key={c.id}>
                      <td className="p-2">
                        <input
                          aria-label={`Select ${c.certificate_no}`}
                          type="checkbox"
                          checked={selectedCertificateIds.includes(c.id)}
                          onChange={(e) =>
                            setSelectedCertificateIds((current) =>
                              e.target.checked
                                ? [...current, c.id]
                                : current.filter((id) => id !== c.id),
                            )
                          }
                        />
                      </td>
                      <td className="p-2 font-semibold">{c.certificate_no}</td>
                      <td className="p-2">{c.recipient_name}</td>
                      <td className="p-2">{c.programme_title}</td>
                      <td className="p-2">
                        {formatCertificateDate(c.issue_date)}
                      </td>
                      <td className="p-2">{c.status}</td>
                      <td className="space-x-3 p-2">
                        <button
                          type="button"
                          className="text-blue-700"
                          onClick={() => open(c.id)}
                        >
                          View / PDF
                        </button>
                        <button
                          type="button"
                          className="text-red-700"
                          onClick={() => toggle(c)}
                        >
                          {c.status === "revoked" ? "Restore" : "Revoke"}
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {detail && (
        <div className="fixed inset-0 z-50 overflow-auto bg-slate-900/70 p-4">
          <div className="mx-auto my-6 max-w-5xl rounded-xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex justify-between print:hidden">
              <strong>Certificate preview</strong>
              <div className="flex gap-2">
                <button
                  onClick={printCertificate}
                  className="rounded bg-blue-900 px-4 py-2 text-white"
                >
                  Print / Save PDF
                </button>
                <button
                  onClick={() => setDetail(null)}
                  className="rounded border px-4 py-2"
                >
                  Close
                </button>
              </div>
            </div>
            {/* Issued certificate: render from the immutable template snapshot saved at issuance. */}
            <div
              id="frpd-certificate-print"
              style={{
                borderColor: (() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).primary_color
                      : "#1e3a8a";
                  } catch {
                    return "#1e3a8a";
                  }
                })(),
                borderStyle: (() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).border_style
                      : "double";
                  } catch {
                    return "double";
                  }
                })(),

                // Apply the background saved with this certificate. Older certificates without
                // background_path safely fall back to a plain white background.
                backgroundColor: "#ffffff",
                backgroundImage: (() => {
                  try {
                    const design = detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot)
                      : {};
                    return design.background_path
                      ? `url("${design.background_path}")`
                      : "none";
                  } catch {
                    return "none";
                  }
                })(),
                // Keep the artwork fitted to the certificate page without tiling.
                backgroundSize: "cover",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",

                color: "#1e293b",
              }}
              className="relative mx-auto aspect-[1.414/1] w-full max-w-4xl border-[8px] bg-white p-8 text-center"
            >
              <div className="absolute inset-2 border border-blue-200 pointer-events-none" />
              <img
                src={(() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).logo_path
                      : "/assets/icons/logo.png";
                  } catch {
                    return "/assets/icons/logo.png";
                  }
                })()}
                alt="FRPD logo"
                className="relative mx-auto mb-2 h-16 object-contain"
              />
              <p className="text-xs font-semibold tracking-[.3em] text-blue-900">
                FIRM OF RESEARCH, POLICY AND DEVELOPMENT
              </p>
              <h1
                className="mt-5 text-4xl font-serif font-bold"
                style={{
                  color: (() => {
                    try {
                      return detail.template_snapshot
                        ? JSON.parse(detail.template_snapshot).primary_color
                        : "#1e3a8a";
                    } catch {
                      return "#1e3a8a";
                    }
                  })(),
                }}
              >
                {(() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).certificate_title
                      : "CERTIFICATE";
                  } catch {
                    return "CERTIFICATE";
                  }
                })()}
              </h1>
              {(() => {
                try {
                  const subtitle = detail.template_snapshot
                    ? JSON.parse(detail.template_snapshot).subtitle
                    : "";
                  return subtitle?.trim() ? (
                    <p className="mt-2 text-sm uppercase tracking-widest text-slate-500">
                      {subtitle.trim()}
                    </p>
                  ) : null;
                } catch {
                  return null;
                }
              })()}
              <p className="mt-5 text-lg">
                {(() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).introduction
                      : "This is proudly presented to";
                  } catch {
                    return "This is proudly presented to";
                  }
                })()}
              </p>
              <h2
                className="mt-2 text-3xl font-bold"
                style={{
                  color: (() => {
                    try {
                      return detail.template_snapshot
                        ? JSON.parse(detail.template_snapshot).primary_color
                        : "#1e3a8a";
                    } catch {
                      return "#1e3a8a";
                    }
                  })(),
                }}
              >
                {detail.recipient_name}
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-base">
                {(() => {
                  try {
                    return detail.template_snapshot
                      ? JSON.parse(detail.template_snapshot).body_text
                      : "For successfully completing / participating in";
                  } catch {
                    return "For successfully completing / participating in";
                  }
                })()}
              </p>

              <p className="mt-3 text-sm">
                {formatCertificateDate(detail.start_date)}
                {detail.start_date && detail.completion_date ? " — " : ""}
                {formatCertificateDate(detail.completion_date)}
              </p>
              {/* Keep signature, QR verification and issue date aligned on one baseline. */}
              <div className="absolute bottom-[11%] left-[4%] right-[4%] grid grid-cols-[2fr_1fr_2fr] items-end text-center">
                <div className="justify-self-center w-full">
                  <div className="signature-line relative mb-2 mx-auto h-10 w-40 max-w-[90%] border-b border-slate-600">
                    <img
                      src="/assets/certificates/managing-director-signature.webp"
                      alt="Managing Director signature"
                      className="signature-mark absolute left-1/2 bottom-0 -translate-x-1/2 w-[38mm] h-[12mm] max-w-full object-contain object-bottom"
                    />
                  </div>
                  <b>{detail.signatory_name || "Authorized Signatory"}</b>
                  <p className="text-xs">
                    {detail.signatory_designation || "FRPD"}
                  </p>
                </div>
                <div className="justify-self-center -translate-y-[8mm]">
                  <img
                    src={qr}
                    alt="QR code for online verification"
                    className="mx-auto h-24 w-24"
                  />
                  <p className="mt-1 text-[9px]">Scan to verify</p>
                  <p className="mt-1 text-[8px] text-slate-500">
                    {detail.certificate_no} · www.frpd.pk
                  </p>
                </div>
                <div className="justify-self-center w-full">
                  <b>{formatCertificateDate(detail.issue_date)}</b>
                  <p className="text-xs">Date of issuance</p>
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-xs text-slate-500 print:hidden">
              Use your browser’s print dialog and choose “Save as PDF”. QR
              generation uses an external QR image service.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
