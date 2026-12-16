import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main className="editorial-main">
        <div className="page-container ep-loading-state">
          Opening your page…
        </div>
      </main>
    );
  }

  if (!user) {
    const nextUrl = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/user/signin?next=${encodeURIComponent(nextUrl)}&reason=auth`}
        replace
      />
    );
  }

  if (requireAdmin && user.role !== "ADMIN") {
    return (
      <main className="editorial-main">
        <div className="page-container" style={{ paddingBlock: "4rem" }}>
          <section className="empty-state">
            <h1 className="empty-state__title">Moderator Access Required</h1>
            <p className="empty-state__description">
              This console is restricted to Everyday Philosophy moderators.
            </p>
          </section>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
