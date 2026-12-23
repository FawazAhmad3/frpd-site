import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

import Navbar from './src/components/shared/Navbar';
import Footer from './src/components/shared/Footer';
import SocialButtons from './src/components/shared/SocialButtons';
import { LanguageProvider } from './src/context/LanguageContext';

// FRPD CMS Components
import AdminLogin from './src/admin/AdminLogin';
import AdminDashboard from './src/admin/AdminDashboard';

// Existing Public Website Pages
import Home from './src/pages/index';
import ResearchWing from './src/pages/research-wing';
import OnlineCourses from './src/pages/online-courses';
import CapacityBuilding from './src/pages/capacity-building';
/*import BusinessTaxServices from './src/pages/business-tax-services';*/
import Consultancy from './src/pages/consultancy';
import WorkshopsEvents from './src/pages/workshops-events';
import Publications from './src/pages/publications';
import DataHub from './src/pages/datahub';
import Mandate from './src/pages/mandate';
// import Governance from './src/pages/governance';
import Careers from './src/pages/careers';
import Contact from './src/pages/contact';
import VerifyCertificate from './src/pages/verify-certificate';
import CertificateVerification from './src/pages/certificate-verification';

// New public News & Media Centre pages
import NewsCentre from './src/pages/news-centre';
import NewsDetail from './src/pages/news-detail';

// Scroll to top when navigating between pages
function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

// Public website layout
function PublicLayout() {
  return (
    <>
      <ScrollToTop />
      <div className="flex flex-col min-h-screen bg-brand-gray text-gray-900 font-sans antialiased">
        <Navbar />

        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/pages/research-wing" element={<ResearchWing />} />
          <Route path="/pages/online-courses" element={<OnlineCourses />} />
          <Route path="/pages/capacity-building" element={<CapacityBuilding />} />

          {/* <Route path="/pages/business-tax-services" element={<BusinessTaxServices />} /> */}

          <Route path="/pages/consultancy" element={<Consultancy />} />
          <Route path="/pages/workshops-events" element={<WorkshopsEvents />} />
          <Route path="/pages/publications" element={<Publications />} />
          <Route path="/pages/datahub" element={<DataHub />} />
          <Route path="/pages/mandate" element={<Mandate />} />

          {/* <Route path="/pages/governance" element={<Governance />} /> */}

          <Route path="/pages/careers" element={<Careers />} />
          <Route path="/pages/contact" element={<Contact />} />

          {/* Public News & Media Centre */}
          <Route path="/news" element={<NewsCentre />} />
          <Route path="/news/:slug" element={<NewsDetail />} />
        </Routes>

        <Footer />
        <SocialButtons />
      </div>
    </>
  );
}

// Main FRPD application
export default function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          {/* CMS Login */}
          <Route path="/admin/login" element={<AdminLogin />} />

          {/* Protected CMS Dashboard */}
          <Route path="/admin/dashboard" element={<AdminDashboard />} />

          {/* Admin home redirects to login */}
          <Route path="/admin" element={<Navigate to="/admin/login" replace />} />

          {/* Public certificate verification: manual certificate-number lookup and existing QR-token route */}
          <Route path="/certificate-verification" element={<CertificateVerification />} />
          <Route path="/verify-certificate/:token" element={<VerifyCertificate />} />

          {/* Existing and new public website */}
          <Route path="/*" element={<PublicLayout />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  );
}
