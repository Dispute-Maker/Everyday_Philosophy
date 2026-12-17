import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { BrandLogo } from "./BrandLogo";
import {
  ChevronDownIcon,
  ExploreIcon,
  HomeIcon,
  ProfileIcon,
  SavedIcon,
  WriteIcon,
} from "./NavIcons";

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const activePath = location.pathname;

  const isHomeActive = activePath === "/";
  const isExploreActive =
    activePath === "/explore" ||
    activePath === "/stories" ||
    activePath === "/topics" ||
    activePath.startsWith("/topic/") ||
    activePath === "/search";
  const isWriteActive =
    activePath === "/blog/add-new" || /^\/blog\/[^/]+\/edit$/.test(activePath);
  const isSavedActive = activePath === "/user/bookmarks";
  const isProfileActive =
    activePath.startsWith("/user/profile") ||
    activePath === "/user/dashboard" ||
    activePath === "/user/signin" ||
    activePath === "/user/signup" ||
    activePath === "/admin/moderation";

  const profileHref = user ? `/user/profile/${user._id}` : "/user/dashboard";

  useEffect(() => {
    setMenuOpen(false);
  }, [activePath, location.search]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        menuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <header className="site-header ep-navbar">
      <div className="ep-navbar__inner">
        <Link
          className="ep-navbar__brand"
          to="/"
          aria-label="Everyday Philosophy — Home"
        >
          <span className="ep-navbar__logo-badge" aria-hidden="true">
            <BrandLogo className="ep-navbar__logo" size={22} />
          </span>
          <span className="ep-navbar__brand-text">Everyday Philosophy</span>
        </Link>

        <nav className="ep-navbar__nav" aria-label="Primary navigation">
          <Link
            className={`ep-nav-link ep-nav-link--home ${
              isHomeActive ? "is-active" : ""
            }`}
            to="/"
            aria-label="Home"
            title="Home"
            aria-current={isHomeActive ? "page" : undefined}
          >
            <HomeIcon active={isHomeActive} className="ep-nav-icon" />
            <span className="ep-nav-label">Home</span>
          </Link>

          <Link
            className={`ep-nav-link ep-nav-link--explore ${
              isExploreActive ? "is-active" : ""
            }`}
            to="/explore"
            aria-label="Explore"
            title="Explore"
            aria-current={isExploreActive ? "page" : undefined}
          >
            <ExploreIcon active={isExploreActive} className="ep-nav-icon" />
            <span className="ep-nav-label">Explore</span>
          </Link>

          <Link
            className={`ep-nav-link ep-nav-link--write ${
              isWriteActive ? "is-active" : ""
            }`}
            to="/blog/add-new"
            aria-label={user ? "Write" : "Write — Sign in to write"}
            title="Write"
            aria-current={isWriteActive ? "page" : undefined}
          >
            <WriteIcon active={isWriteActive} className="ep-nav-icon" />
            <span className="ep-nav-label">Write</span>
          </Link>

          <Link
            className={`ep-nav-link ep-nav-link--saved ${
              isSavedActive ? "is-active" : ""
            }`}
            to="/user/bookmarks"
            aria-label={user ? "Saved" : "Saved — Sign in to view bookmarks"}
            title="Saved"
            aria-current={isSavedActive ? "page" : undefined}
          >
            <SavedIcon active={isSavedActive} className="ep-nav-icon" />
            <span className="ep-nav-label">Saved</span>
          </Link>

          <div className="ep-nav-profile-slot" ref={accountMenuRef}>
            <Link
              className={`ep-nav-link ep-nav-link--profile ${
                isProfileActive ? "is-active" : ""
              }`}
              to={profileHref}
              aria-label={user ? `Profile — ${user.fullName}` : "Profile"}
              title={user ? `${user.fullName} — Profile` : "Profile"}
              aria-current={isProfileActive ? "page" : undefined}
            >
              <ProfileIcon active={isProfileActive} className="ep-nav-icon" />
              <span className="ep-nav-label">Profile</span>
            </Link>

            {user && (
              <button
                type="button"
                className={`ep-nav-account-toggle ${menuOpen ? "is-open" : ""}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="ep-account-menu-dropdown"
                aria-label="Account options"
                title="Account options"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <ChevronDownIcon className="ep-nav-account-toggle__chevron" />
              </button>
            )}

            {user && menuOpen && (
              <div
                id="ep-account-menu-dropdown"
                className="ep-account-dropdown"
                role="menu"
                aria-label="Account management"
              >
                <div className="ep-account-dropdown__header">
                  <span className="ep-account-dropdown__name">
                    {user.fullName}
                  </span>
                  {user.email && (
                    <span className="ep-account-dropdown__email">
                      {user.email}
                    </span>
                  )}
                </div>
                <Link
                  className="ep-account-dropdown__item"
                  to={`/user/profile/${user._id}`}
                  role="menuitem"
                >
                  Public Profile
                </Link>
                <Link
                  className="ep-account-dropdown__item"
                  to="/user/dashboard"
                  role="menuitem"
                >
                  My Writings &amp; Drafts
                </Link>
                <Link
                  className="ep-account-dropdown__item"
                  to="/user/profile/edit"
                  role="menuitem"
                >
                  Edit Profile
                </Link>
                {user.role === "ADMIN" && (
                  <Link
                    className="ep-account-dropdown__item"
                    to="/admin/moderation"
                    role="menuitem"
                  >
                    Moderation
                  </Link>
                )}
                <button
                  type="button"
                  className="ep-account-dropdown__item ep-account-dropdown__item--danger"
                  role="menuitem"
                  onClick={handleLogout}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
