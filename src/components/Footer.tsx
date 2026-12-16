import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function Footer() {
  const { user } = useAuth();
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="page-container site-footer__inner">
        <div className="site-footer__top">
          <div className="site-footer__brand">
            <Link
              className="site-footer__wordmark"
              to="/"
              aria-label="Everyday Philosophy home"
            >
              Everyday Philosophy
              <span className="site-brand__dot" aria-hidden="true">
                .
              </span>
            </Link>
            <p className="site-footer__tagline">
              Thoughts on life, written by people living it.
            </p>
          </div>

          <nav className="site-footer__nav" aria-label="Footer navigation">
            <Link className="site-footer__link" to="/explore">
              Explore
            </Link>
            <Link className="site-footer__link" to="/topics">
              Themes
            </Link>
            <Link className="site-footer__link" to="/search">
              Search
            </Link>
            {user ? (
              <>
                <Link className="site-footer__link" to="/blog/add-new">
                  Write
                </Link>
                <Link className="site-footer__link" to="/user/dashboard">
                  My Writings
                </Link>
                <Link className="site-footer__link" to="/user/bookmarks">
                  Bookmarks
                </Link>
              </>
            ) : (
              <>
                <Link className="site-footer__link" to="/user/signin">
                  Sign in
                </Link>
                <Link className="site-footer__link" to="/user/signup">
                  Start Writing
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="site-footer__bottom">
          <p className="site-footer__copyright">
            &copy; {year} Everyday Philosophy. An independent literary journal and
            community writing space.
          </p>
        </div>
      </div>
    </footer>
  );
}
