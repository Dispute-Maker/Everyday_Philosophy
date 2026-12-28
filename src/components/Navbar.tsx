import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  FileText,
  LogOut,
  Menu,
  Pencil,
  Search,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { CANONICAL_THEMES } from "../utils/editorial";
import { BrandLogo } from "./BrandLogo";
import {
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState("");
  const [avatarLoadError, setAvatarLoadError] = useState(false);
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

  const hasCustomAvatar = Boolean(
    user?.profileImageURL &&
      user.profileImageURL !== "/images/default.png" &&
      !avatarLoadError
  );

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.profileImageURL]);

  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
  }, [activePath, location.search]);

  useEffect(() => {
    if (activePath === "/explore" || activePath === "/search") {
      const q = new URLSearchParams(location.search).get("q") || "";
      setMobileSearch(q);
    }
  }, [activePath, location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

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
        setDrawerOpen(false);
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
    setDrawerOpen(false);
    await logout();
    navigate("/");
  }

  function handleMobileSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = mobileSearch.trim();
    setDrawerOpen(false);
    if (trimmed) {
      navigate(`/explore?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/explore");
    }
  }

  return (
    <>
      <header className="site-header ep-navbar">
        <div className="ep-navbar__mobile-bar">
          <button
            type="button"
            className="ep-mobile-menu-btn"
            aria-label={drawerOpen ? "Close menu" : "Open menu"}
            aria-expanded={drawerOpen}
            aria-controls="ep-mobile-drawer"
            onClick={() => setDrawerOpen((prev) => !prev)}
          >
            <Menu size={22} strokeWidth={1.9} aria-hidden="true" />
          </button>

          <form
            className="ep-mobile-search-pill"
            role="search"
            aria-label="Search Everyday Philosophy"
            onSubmit={handleMobileSearchSubmit}
          >
            <Link
              className="ep-mobile-search-pill__logo"
              to="/"
              aria-label="Everyday Philosophy — Home"
            >
              <BrandLogo className="ep-navbar__logo" size={16} />
            </Link>
            <input
              type="search"
              className="ep-mobile-search-pill__input"
              value={mobileSearch}
              onChange={(e) => setMobileSearch(e.target.value)}
              placeholder="Search reflections…"
              aria-label="Search reflections"
              autoComplete="off"
            />
            {mobileSearch ? (
              <button
                type="button"
                className="ep-mobile-search-pill__clear"
                aria-label="Clear search"
                onClick={() => {
                  setMobileSearch("");
                  if (activePath === "/explore") {
                    navigate("/explore");
                  }
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="ep-mobile-search-pill__submit"
                aria-label="Submit search"
              >
                <Search size={16} aria-hidden="true" />
              </button>
            )}
          </form>
        </div>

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
            {user ? (
              <button
                type="button"
                className={`ep-nav-link ep-nav-link--profile ${
                  isProfileActive ? "is-active" : ""
                } ${menuOpen ? "is-open" : ""}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="ep-account-menu-dropdown"
                aria-label={`${user.fullName} — Profile & account options`}
                title={`${user.fullName} — Profile`}
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                {hasCustomAvatar ? (
                  <img
                    src={user.profileImageURL}
                    alt=""
                    className="ep-nav-avatar"
                    width={28}
                    height={28}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarLoadError(true)}
                  />
                ) : (
                  <ProfileIcon
                    active={isProfileActive || menuOpen}
                    className="ep-nav-icon"
                  />
                )}
              </button>
            ) : (
              <Link
                className={`ep-nav-link ep-nav-link--profile ${
                  isProfileActive ? "is-active" : ""
                }`}
                to="/user/dashboard"
                aria-label="Profile"
                title="Profile"
                aria-current={isProfileActive ? "page" : undefined}
              >
                <ProfileIcon active={isProfileActive} className="ep-nav-icon" />
              </Link>
            )}

            {user && menuOpen && (
              <div
                id="ep-account-menu-dropdown"
                className="ep-account-dropdown"
                role="menu"
                aria-label="Account management"
              >
                <div className="ep-account-dropdown__header">
                  {hasCustomAvatar ? (
                    <img
                      src={user.profileImageURL}
                      alt=""
                      className="ep-account-dropdown__avatar"
                      width={32}
                      height={32}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarLoadError(true)}
                    />
                  ) : (
                    <span
                      className="ep-account-dropdown__avatar-fallback"
                      aria-hidden="true"
                    >
                      <ProfileIcon active className="ep-account-dropdown__avatar-icon" />
                    </span>
                  )}
                  <div className="ep-account-dropdown__identity">
                    <span className="ep-account-dropdown__name">
                      {user.fullName}
                    </span>
                    {user.email && (
                      <span className="ep-account-dropdown__email">
                        {user.email}
                      </span>
                    )}
                  </div>
                </div>

                <Link
                  className="ep-account-dropdown__item"
                  to={`/user/profile/${user._id}`}
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                >
                  <ProfileIcon
                    active={activePath.startsWith("/user/profile") && activePath !== "/user/profile/edit"}
                    className="ep-account-dropdown__icon"
                  />
                  <span>Profile</span>
                </Link>
                <Link
                  className="ep-account-dropdown__item"
                  to="/user/dashboard"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                >
                  <FileText
                    size={16}
                    strokeWidth={1.85}
                    className="ep-account-dropdown__icon"
                    aria-hidden="true"
                  />
                  <span>My Writings &amp; Drafts</span>
                </Link>
                <Link
                  className="ep-account-dropdown__item"
                  to="/user/profile/edit"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                >
                  <Pencil
                    size={16}
                    strokeWidth={1.85}
                    className="ep-account-dropdown__icon"
                    aria-hidden="true"
                  />
                  <span>Edit Profile</span>
                </Link>
                {user.role === "ADMIN" && (
                  <Link
                    className="ep-account-dropdown__item"
                    to="/admin/moderation"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                  >
                    <Shield
                      size={16}
                      strokeWidth={1.85}
                      className="ep-account-dropdown__icon"
                      aria-hidden="true"
                    />
                    <span>Moderation</span>
                  </Link>
                )}
                <div className="ep-account-dropdown__divider" role="separator" />
                <button
                  type="button"
                  className="ep-account-dropdown__item ep-account-dropdown__item--danger"
                  role="menuitem"
                  onClick={handleLogout}
                >
                  <LogOut
                    size={16}
                    strokeWidth={1.85}
                    className="ep-account-dropdown__icon"
                    aria-hidden="true"
                  />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </nav>
        </div>
      </header>

      {drawerOpen && (
        <div
          className="ep-mobile-drawer-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            id="ep-mobile-drawer"
            className="ep-mobile-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ep-mobile-drawer__head">
              <Link
                className="ep-mobile-drawer__brand"
                to="/"
                onClick={() => setDrawerOpen(false)}
              >
                <span className="ep-navbar__logo-badge" aria-hidden="true">
                  <BrandLogo className="ep-navbar__logo" size={19} />
                </span>
                <span>Everyday Philosophy</span>
              </Link>
              <button
                type="button"
                className="ep-mobile-drawer__close"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="ep-mobile-drawer__body">
              <div className="ep-mobile-drawer__section">
                <p className="ep-mobile-drawer__heading">Browse</p>
                <Link
                  className={`ep-mobile-drawer__link ${isHomeActive ? "is-active" : ""}`}
                  to="/"
                  onClick={() => setDrawerOpen(false)}
                >
                  <HomeIcon active={isHomeActive} className="ep-mobile-drawer__icon" />
                  <span>Home</span>
                </Link>
                <Link
                  className={`ep-mobile-drawer__link ${isExploreActive ? "is-active" : ""}`}
                  to="/explore"
                  onClick={() => setDrawerOpen(false)}
                >
                  <ExploreIcon active={isExploreActive} className="ep-mobile-drawer__icon" />
                  <span>Explore Writings</span>
                </Link>
                <Link
                  className={`ep-mobile-drawer__link ${isWriteActive ? "is-active" : ""}`}
                  to="/blog/add-new"
                  onClick={() => setDrawerOpen(false)}
                >
                  <WriteIcon active={isWriteActive} className="ep-mobile-drawer__icon" />
                  <span>Write a Reflection</span>
                </Link>
                <Link
                  className={`ep-mobile-drawer__link ${isSavedActive ? "is-active" : ""}`}
                  to="/user/bookmarks"
                  onClick={() => setDrawerOpen(false)}
                >
                  <SavedIcon active={isSavedActive} className="ep-mobile-drawer__icon" />
                  <span>Saved Reading List</span>
                </Link>
              </div>

              <div className="ep-mobile-drawer__section">
                <p className="ep-mobile-drawer__heading">Core Themes</p>
                {CANONICAL_THEMES.map((theme) => (
                  <Link
                    key={theme.slug}
                    className="ep-mobile-drawer__link ep-mobile-drawer__link--theme"
                    to={`/explore?topic=${encodeURIComponent(theme.slug)}`}
                    onClick={() => setDrawerOpen(false)}
                  >
                    <span>{theme.label}</span>
                  </Link>
                ))}
                <Link
                  className="ep-mobile-drawer__link ep-mobile-drawer__link--subtle"
                  to="/topics"
                  onClick={() => setDrawerOpen(false)}
                >
                  <span>View all themes &rarr;</span>
                </Link>
              </div>

              <div className="ep-mobile-drawer__section">
                <p className="ep-mobile-drawer__heading">Account</p>
                {user ? (
                  <>
                    <Link
                      className="ep-mobile-drawer__link"
                      to={`/user/profile/${user._id}`}
                      onClick={() => setDrawerOpen(false)}
                    >
                      <ProfileIcon className="ep-mobile-drawer__icon" />
                      <span>{user.fullName}</span>
                    </Link>
                    <Link
                      className="ep-mobile-drawer__link"
                      to="/user/dashboard"
                      onClick={() => setDrawerOpen(false)}
                    >
                      <FileText size={17} strokeWidth={1.8} className="ep-mobile-drawer__icon" aria-hidden="true" />
                      <span>My Writings &amp; Drafts</span>
                    </Link>
                    <Link
                      className="ep-mobile-drawer__link"
                      to="/user/profile/edit"
                      onClick={() => setDrawerOpen(false)}
                    >
                      <Pencil size={17} strokeWidth={1.8} className="ep-mobile-drawer__icon" aria-hidden="true" />
                      <span>Edit Profile</span>
                    </Link>
                    {user.role === "ADMIN" && (
                      <Link
                        className="ep-mobile-drawer__link"
                        to="/admin/moderation"
                        onClick={() => setDrawerOpen(false)}
                      >
                        <Shield size={17} strokeWidth={1.8} className="ep-mobile-drawer__icon" aria-hidden="true" />
                        <span>Moderation</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      className="ep-mobile-drawer__link ep-mobile-drawer__link--danger"
                      onClick={handleLogout}
                    >
                      <LogOut size={17} strokeWidth={1.8} className="ep-mobile-drawer__icon" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      className="ep-mobile-drawer__link"
                      to="/user/signin"
                      onClick={() => setDrawerOpen(false)}
                    >
                      <ProfileIcon className="ep-mobile-drawer__icon" />
                      <span>Sign in</span>
                    </Link>
                    <Link
                      className="ep-mobile-drawer__link ep-mobile-drawer__link--cta"
                      to="/user/signup"
                      onClick={() => setDrawerOpen(false)}
                    >
                      <span>Create an account</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
