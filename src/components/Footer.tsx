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
            </Link>
            <p className="site-footer__tagline">
              A quiet editorial space for thoughts, stories, and grounded
              discussion about everyday life.
            </p>
          </div>

          <nav className="site-footer__nav" aria-label="Footer navigation">
            <Link className="site-footer__link" to="/">
              Home
            </Link>
            <Link className="site-footer__link" to="/explore">
              Explore
            </Link>
            <Link className="site-footer__link" to="/topics">
              Themes
            </Link>
            <Link className="site-footer__link" to="/blog/add-new">
              Write
            </Link>
            <Link className="site-footer__link" to="/user/bookmarks">
              Saved
            </Link>
            {user ? (
              <Link
                className="site-footer__link"
                to={`/user/profile/${user._id}`}
              >
                Profile
              </Link>
            ) : (
              <Link className="site-footer__link" to="/user/signin">
                Sign in
              </Link>
            )}
          </nav>
        </div>

        <div className="site-footer__bottom">
          <p className="site-footer__copyright">
            &copy; {year} Everyday Philosophy. Writing comes first.
          </p>
          <div className="ep-footer-legal" aria-label="Legal and contact links">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/contact">Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
