import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  ExploreIcon,
  HomeIcon,
  ProfileIcon,
  SavedIcon,
  WriteIcon,
} from "./NavIcons";

export function MobileBottomNav() {
  const { user } = useAuth();
  const location = useLocation();
  const [avatarLoadError, setAvatarLoadError] = useState(false);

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

  const profileHref = user ? `/user/profile/${user._id}` : "/user/signin";

  return (
    <nav className="ep-mobile-bottom-nav" aria-label="Mobile navigation">
      <Link
        className={`ep-mobile-bottom-nav__item ${isHomeActive ? "is-active" : ""}`}
        to="/"
        aria-current={isHomeActive ? "page" : undefined}
      >
        <span className="ep-mobile-bottom-nav__icon-wrap">
          <HomeIcon active={isHomeActive} className="ep-mobile-bottom-nav__icon" />
        </span>
        <span className="ep-mobile-bottom-nav__label">Home</span>
      </Link>

      <Link
        className={`ep-mobile-bottom-nav__item ${isExploreActive ? "is-active" : ""}`}
        to="/explore"
        aria-current={isExploreActive ? "page" : undefined}
      >
        <span className="ep-mobile-bottom-nav__icon-wrap">
          <ExploreIcon active={isExploreActive} className="ep-mobile-bottom-nav__icon" />
        </span>
        <span className="ep-mobile-bottom-nav__label">Explore</span>
      </Link>

      <Link
        className={`ep-mobile-bottom-nav__item ep-mobile-bottom-nav__item--create ${
          isWriteActive ? "is-active" : ""
        }`}
        to="/blog/add-new"
        aria-label={user ? "Write" : "Write — Sign in to write"}
        aria-current={isWriteActive ? "page" : undefined}
      >
        <span className="ep-mobile-bottom-nav__icon-wrap ep-mobile-bottom-nav__icon-wrap--create">
          <WriteIcon active={isWriteActive} className="ep-mobile-bottom-nav__icon" />
        </span>
        <span className="ep-mobile-bottom-nav__label">Create</span>
      </Link>

      <Link
        className={`ep-mobile-bottom-nav__item ${isSavedActive ? "is-active" : ""}`}
        to="/user/bookmarks"
        aria-current={isSavedActive ? "page" : undefined}
      >
        <span className="ep-mobile-bottom-nav__icon-wrap">
          <SavedIcon active={isSavedActive} className="ep-mobile-bottom-nav__icon" />
        </span>
        <span className="ep-mobile-bottom-nav__label">Saved</span>
      </Link>

      <Link
        className={`ep-mobile-bottom-nav__item ${isProfileActive ? "is-active" : ""}`}
        to={profileHref}
        aria-label={user ? `${user.fullName} — Profile` : "Sign in"}
        aria-current={isProfileActive ? "page" : undefined}
      >
        <span className="ep-mobile-bottom-nav__icon-wrap">
          {hasCustomAvatar ? (
            <img
              src={user!.profileImageURL}
              alt=""
              className="ep-mobile-bottom-nav__avatar"
              width={22}
              height={22}
              referrerPolicy="no-referrer"
              onError={() => setAvatarLoadError(true)}
            />
          ) : (
            <ProfileIcon active={isProfileActive} className="ep-mobile-bottom-nav__icon" />
          )}
        </span>
        <span className="ep-mobile-bottom-nav__label">You</span>
      </Link>
    </nav>
  );
}
