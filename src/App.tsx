import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Footer } from "./components/Footer";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { Navbar } from "./components/Navbar";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { ArticlePage } from "./pages/ArticlePage";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
} from "./pages/AuthPages";
import { BookmarksPage } from "./pages/BookmarksPage";
import { EditProfilePage } from "./pages/EditProfilePage";
import { ExplorePage } from "./pages/ExplorePage";
import { HomePage } from "./pages/HomePage";
import { ContactPage, PrivacyPage, TermsPage } from "./pages/LegalPages";
import { ModerationPage } from "./pages/ModerationPage";
import { MyWritingsPage } from "./pages/MyWritingsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SearchPage } from "./pages/SearchPage";
import { TopicsPage } from "./pages/TopicsPage";
import { WritePage } from "./pages/WritePage";

function getBodyClassForPath(pathname: string): string {
  if (pathname === "/") return "home-poster-page";
  if (pathname === "/blog/add-new" || /^\/blog\/[^/]+\/edit$/.test(pathname)) {
    return "studio-page";
  }
  if (/^\/blog\/[^/]+$/.test(pathname)) {
    return "article-page";
  }
  return "editorial-page";
}

function getPageThemeForPath(pathname: string): string {
  if (pathname === "/") return "home";
  if (pathname === "/blog/add-new" || /^\/blog\/[^/]+\/edit$/.test(pathname)) {
    return "studio";
  }
  if (/^\/blog\/[^/]+$/.test(pathname)) {
    return "reading";
  }
  if (pathname === "/topics") {
    return "topics";
  }
  if (
    pathname === "/explore" ||
    pathname === "/stories" ||
    pathname === "/thinkers" ||
    pathname.startsWith("/topic/") ||
    pathname === "/search" ||
    pathname === "/privacy" ||
    pathname === "/terms" ||
    pathname === "/contact"
  ) {
    return "explore";
  }
  if (
    pathname === "/user/signin" ||
    pathname === "/user/signup" ||
    pathname === "/user/forgot-password" ||
    pathname === "/user/reset-password"
  ) {
    return "auth";
  }
  return "profile";
}

function NotFoundPage() {
  return (
    <main className="editorial-main" id="main-content">
      <div className="page-container ep-state-shell">
        <section className="empty-state">
          <h1 className="empty-state__title">Page not found</h1>
          <p className="empty-state__description">
            The reflection or page you are looking for isn&rsquo;t here.
          </p>
          <div className="empty-state__actions">
            <Link className="btn-editorial btn-editorial-primary" to="/">
              Back Home
            </Link>
            <Link
              className="btn-editorial btn-editorial-secondary"
              to="/explore"
            >
              Explore Writings
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export function App() {
  const location = useLocation();

  useEffect(() => {
    document.body.className = getBodyClassForPath(location.pathname);
    document.body.setAttribute(
      "data-page-theme",
      getPageThemeForPath(location.pathname)
    );
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname]);

  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/stories" element={<Navigate to="/explore" replace />} />
        <Route path="/thinkers" element={<Navigate to="/explore" replace />} />
        <Route path="/topics" element={<TopicsPage />} />
        <Route path="/topic/:slug" element={<ExplorePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/contact" element={<ContactPage />} />

        <Route
          path="/blog/add-new"
          element={
            <ProtectedRoute>
              <WritePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/blog/:id/edit"
          element={
            <ProtectedRoute>
              <WritePage />
            </ProtectedRoute>
          }
        />
        <Route path="/blog/:id" element={<ArticlePage />} />

        <Route path="/user/signin" element={<SignInPage />} />
        <Route path="/user/signup" element={<SignUpPage />} />
        <Route path="/user/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/user/reset-password" element={<ResetPasswordPage />} />

        <Route
          path="/user/dashboard"
          element={
            <ProtectedRoute>
              <MyWritingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-writings"
          element={<Navigate to="/user/dashboard" replace />}
        />
        <Route
          path="/user/bookmarks"
          element={
            <ProtectedRoute>
              <BookmarksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/user/profile/edit"
          element={
            <ProtectedRoute>
              <EditProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="/user/profile/:id" element={<ProfilePage />} />

        <Route
          path="/admin/moderation"
          element={
            <ProtectedRoute requireAdmin>
              <ModerationPage />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {location.pathname === "/" && <Footer />}
      <MobileBottomNav />
    </>
  );
}
export default App;
