import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

type Certificate = {
  certificate_no: string;
  recipient_name: string;
  certificate_type: string;
  programme_title: string;
  issue_date: string;
  status: string;
};

export default function CertificateVerification() {
  const [certificateNo, setCertificateNo] = useState('');
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const number = certificateNo.trim();
    if (!number) {
      setError('Please enter a certificate number.');
      setCertificate(null);
      setSearched(false);
      return;
    }

    setLoading(true);
    setError('');
    setCertificate(null);
    setSearched(false);

    try {
      const response = await fetch(
        `/api/certificates/verify.php?certificate_no=${encodeURIComponent(number)}`,
        { method: 'GET', cache: 'no-store' }
      );
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'The verification service is temporarily unavailable.');
      }

      setCertificate(result.certificate || null);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify this certificate.');
    } finally {
      setLoading(false);
    }
  }

  const isValid = certificate?.status?.toLowerCase() === 'valid';

  return (
    <main className="min-h-[65vh] bg-slate-50 px-4 py-14 sm:py-20">
      <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-blue-950 px-6 py-8 text-center text-white sm:px-10">
          <img
            src="/assets/icons/logo.png"
            alt="FRPD"
            className="mx-auto mb-4 h-14 w-auto object-contain"
          />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-100">
            Firm of Research, Policy and Development
          </p>
          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Certificate Verification</h1>
          <p className="mt-2 text-sm text-blue-100">
            Verify the authenticity and current status of an FRPD-issued certificate.
          </p>
        </div>

        <div className="p-6 sm:p-10">
          <form onSubmit={handleSubmit} className="space-y-4">
            <label htmlFor="certificate-number" className="block text-sm font-semibold text-slate-800">
              Certificate Number
            </label>
            <input
              id="certificate-number"
              type="text"
              value={certificateNo}
              onChange={(event) => setCertificateNo(event.target.value)}
              placeholder="e.g. FRPD-CERT-2026-XXXXXXXX"
              autoComplete="off"
              maxLength={80}
              className="w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-900 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Checking certificate…' : 'Verify Certificate'}
            </button>
          </form>

          {error && (
            <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700">
              {error}
            </p>
          )}

          {searched && !certificate && (
            <div role="status" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
              <p className="font-semibold text-amber-900">Certificate not found</p>
              <p className="mt-1 text-sm text-amber-800">
                No certificate matched the number entered. Please check the number and try again.
              </p>
            </div>
          )}

          {certificate && (
            <section aria-live="polite" className="mt-7 space-y-4">
              <div className={`rounded-lg p-4 text-center ${isValid ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
                <p className="text-xs font-bold uppercase tracking-wider">Verification Result</p>
                <p className="mt-1 text-xl font-extrabold">
                  {isValid ? 'VALID CERTIFICATE' : certificate.status.toUpperCase() + ' CERTIFICATE'}
                </p>
                <p className="mt-1 text-sm">
                  {isValid
                    ? 'This certificate is recorded in the FRPD database.'
                    : 'This certificate is not currently valid. Please contact FRPD for clarification.'}
                </p>
              </div>

              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  ['Certificate Number', certificate.certificate_no],
                  ['Certificate Holder', certificate.recipient_name],
                  ['Certificate Type', certificate.certificate_type],
                  ['Programme', certificate.programme_title],
                  ['Issue Date', certificate.issue_date],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-slate-50 p-4">
                    <dt className="text-xs font-medium text-slate-500">{label}</dt>
                    <dd className="mt-1 break-words font-semibold text-slate-900">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <p className="mt-8 text-center text-xs leading-5 text-slate-500">
            This service confirms certificate records held by FRPD. If you need assistance,
            please contact FRPD through its official website.
          </p>
          <p className="mt-4 text-center">
            <Link to="/" className="text-sm font-semibold text-blue-800 underline hover:text-blue-600">
              Return to FRPD website
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
