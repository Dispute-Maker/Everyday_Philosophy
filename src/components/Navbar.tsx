import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const activePath = location.pathname;
  const isHomePage = activePath === "/";
  const isExploreActive =
    activePath === "/explore" ||
    activePath === "/stories" ||
    activePath === "/topics" ||
    activePath.startsWith("/topic/");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (activePath === "/search" || activePath === "/explore") {
      setSearchInput(params.get("q") || "");
    } else {
      setSearchInput("");
    }
    setMenuOpen(false);
    setDrawerOpen(false);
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

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setDrawerOpen(false);
    if (trimmed) {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/search");
    }
  }

  async function handleLogout() {
    setMenuOpen(false);
    setDrawerOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <Link
            className="site-brand"
            to="/"
            aria-label="Everyday Philosophy home"
          >
            Everyday Philosophy
            <span className="site-brand__dot" aria-hidden="true">
              .
            </span>
          </Link>

          <nav className="site-nav" aria-label="Primary navigation">
            <Link
              className={`site-nav__link ${isHomePage ? "is-active" : ""}`}
              to="/"
              aria-current={isHomePage ? "page" : undefined}
            >
              Home
            </Link>

            {!isHomePage && (
              <Link
                className={`site-nav__link ${isExploreActive ? "is-active" : ""}`}
                to="/explore"
                aria-current={isExploreActive ? "page" : undefined}
              >
                Explore
              </Link>
            )}

            {!isHomePage && user && (
              <Link
                className={`site-nav__link ${activePath.startsWith("/blog/add-new") ? "is-active" : ""}`}
                to="/blog/add-new"
                aria-current={
                  activePath.startsWith("/blog/add-new") ? "page" : undefined
                }
              >
                Write
              </Link>
            )}

            {!isHomePage && !user && (
              <Link
                className={`site-nav__link ${activePath === "/user/signin" ? "is-active" : ""}`}
                to="/user/signin"
                aria-current={activePath === "/user/signin" ? "page" : undefined}
              >
                Sign in
              </Link>
            )}
          </nav>

          <div className="site-header__actions">
            {!isHomePage && (
              <>
                <form
                  className="nav-search"
                  onSubmit={handleSearchSubmit}
                  role="search"
                  aria-label="Search essays and ideas"
                >
                  <label htmlFor="nav-search-input" className="sr-only">
                    Search essays and ideas
                  </label>
                  <input
                    type="search"
                    id="nav-search-input"
                    name="q"
                    className="nav-search__input"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search ideas..."
                    maxLength={100}
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="nav-search__submit"
                    aria-label="Submit search"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <path d="m21 21-4.3-4.3" />
                    </svg>
                  </button>
                </form>

                <Link
                  className="nav-search-mobile-link"
                  to="/search"
                  aria-label="Search essays and ideas"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </Link>
              </>
            )}

            <div
              className={`site-header__desktop-auth ${
                isHomePage ? "site-header__desktop-auth--always" : ""
              }`}
            >
              {user ? (
                <div className="account-menu" ref={accountMenuRef}>
                  <button
                    type="button"
                    className={
                      isHomePage
                        ? "nav-profile-trigger"
                        : "account-menu__trigger"
                    }
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-controls="account-menu-dropdown"
                    aria-label={
                      isHomePage
                        ? `Account menu for ${user.fullName}`
                        : undefined
                    }
                    title={user.fullName}
                    onClick={() => setMenuOpen((prev) => !prev)}
                  >
                    {isHomePage ? (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8.25" r="3.75" />
                        <path d="M5 19.25c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5" />
                      </svg>
                    ) : (
                      <>
                        <span className="account-menu__name">
                          {user.fullName}
                        </span>
                        <svg
                          className="account-menu__chevron"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </>
                    )}
                  </button>

                  {menuOpen && (
                    <div
                      id="account-menu-dropdown"
                      className="account-menu__dropdown"
                      role="menu"
                    >
                      <div className="account-menu__meta">
                        <span className="account-menu__meta-name">
                          {user.fullName}
                        </span>
                        {user.email && (
                          <span className="account-menu__meta-email">
                            {user.email}
                          </span>
                        )}
                      </div>
                      <Link
                        className="account-menu__item"
                        to="/user/dashboard"
                        role="menuitem"
                      >
                        My Writings
                      </Link>
                      <Link
                        className="account-menu__item"
                        to="/user/bookmarks"
                        role="menuitem"
                      >
                        Bookmarks
                      </Link>
                      <Link
                        className="account-menu__item"
                        to={`/user/profile/${user._id}`}
                        role="menuitem"
                      >
                        Public Profile
                      </Link>
                      <Link
                        className="account-menu__item"
                        to="/user/profile/edit"
                        role="menuitem"
                      >
                        Edit Profile
                      </Link>
                      {user.role === "ADMIN" && (
                        <Link
                          className="account-menu__item"
                          to="/admin/moderation"
                          role="menuitem"
                        >
                          Moderation
                        </Link>
                      )}
                      <button
                        type="button"
                        className="account-menu__item"
                        style={{
                          width: "100%",
                          textAlign: "left",
                          background: "transparent",
                          border: 0,
                          cursor: "pointer",
                        }}
                        role="menuitem"
                        onClick={handleLogout}
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              ) : isHomePage ? (
                <Link
                  className="nav-profile-trigger"
                  to="/user/signin"
                  aria-label="Sign in"
                  title="Sign in"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="8.25" r="3.75" />
                    <path d="M5 19.25c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5" />
                  </svg>
                </Link>
              ) : (
                <Link
                  className="btn-editorial btn-editorial-primary"
                  to="/user/signup"
                  aria-current={
                    activePath === "/user/signup" ? "page" : undefined
                  }
                >
                  Start Writing
                </Link>
              )}
            </div>

            <button
              type="button"
              className="nav-menu-trigger"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {drawerOpen && (
        <>
          <div
            className="nav-drawer-backdrop is-open"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="mobile-nav-drawer"
            className="nav-drawer is-open"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-nav-title"
          >
            <div className="nav-drawer__header">
              <h2 className="nav-drawer__title" id="mobile-nav-title">
                Everyday Philosophy
              </h2>
              <button
                type="button"
                className="nav-drawer__close"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div className="nav-drawer__body">
              <form
                className="nav-drawer__search"
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label="Search essays and ideas"
              >
                <label htmlFor="mobile-nav-search-input" className="sr-only">
                  Search essays and ideas
                </label>
                <input
                  type="search"
                  id="mobile-nav-search-input"
                  name="q"
                  className="nav-drawer__search-input"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search ideas..."
                  maxLength={100}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="nav-drawer__search-btn"
                  aria-label="Submit search"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </button>
              </form>

              <nav className="nav-drawer__links" aria-label="Mobile navigation">
                <Link
                  className={`nav-drawer__link ${activePath === "/" ? "is-active" : ""}`}
                  to="/"
                >
                  Home
                </Link>
                <Link
                  className={`nav-drawer__link ${isExploreActive ? "is-active" : ""}`}
                  to="/explore"
                >
                  Explore
                </Link>
                {user ? (
                  <>
                    <Link
                      className={`nav-drawer__link ${activePath.startsWith("/blog/add-new") ? "is-active" : ""}`}
                      to="/blog/add-new"
                    >
                      Write
                    </Link>
                    <Link
                      className={`nav-drawer__link ${activePath === "/user/dashboard" ? "is-active" : ""}`}
                      to="/user/dashboard"
                    >
                      My Writings
                    </Link>
                    <Link
                      className={`nav-drawer__link ${activePath === "/user/bookmarks" ? "is-active" : ""}`}
                      to="/user/bookmarks"
                    >
                      Bookmarks
                    </Link>
                    <Link
                      className={`nav-drawer__link ${activePath === `/user/profile/${user._id}` ? "is-active" : ""}`}
                      to={`/user/profile/${user._id}`}
                    >
                      Public Profile
                    </Link>
                    <Link
                      className={`nav-drawer__link ${activePath === "/user/profile/edit" ? "is-active" : ""}`}
                      to="/user/profile/edit"
                    >
                      Edit Profile
                    </Link>
                    {user.role === "ADMIN" && (
                      <Link
                        className={`nav-drawer__link ${activePath === "/admin/moderation" ? "is-active" : ""}`}
                        to="/admin/moderation"
                      >
                        Moderation
                      </Link>
                    )}
                    <button
                      type="button"
                      className="nav-drawer__link"
                      style={{
                        background: "transparent",
                        border: 0,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                      onClick={handleLogout}
                    >
                      Logout
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      className={`nav-drawer__link ${activePath === "/user/signin" ? "is-active" : ""}`}
                      to="/user/signin"
                    >
                      Sign in
                    </Link>
                    <Link
                      className={`nav-drawer__link ${activePath === "/user/signup" ? "is-active" : ""}`}
                      to="/user/signup"
                    >
                      Start Writing
                    </Link>
                  </>
                )}
              </nav>

              {user && (
                <div className="nav-drawer__footer">
                  <div className="nav-drawer__user">
                    <span className="nav-drawer__user-name">
                      {user.fullName}
                    </span>
                    {user.email && (
                      <span className="nav-drawer__user-email">
                        {user.email}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
}
