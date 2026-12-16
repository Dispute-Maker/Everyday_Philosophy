import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { StoryCard } from "../components/StoryCard";
import type { PostSummary } from "../types";
import { formatMemberSince } from "../utils/editorial";

interface AuthorProfileData {
  _id: string;
  fullName: string;
  bio: string;
  profileImageURL: string;
  createdAt: string | null;
  isEditorialAccount: boolean;
}

export function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [author, setAuthor] = useState<AuthorProfileData | null>(null);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getUserProfile(id)
      .then((res) => {
        if (!active) return;
        setAuthor(res.author);
        setPosts(res.posts);
        setIsOwner(res.isOwner);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Author profile not found."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  if (loading) {
    return (
      <main className="editorial-main" id="main-content">
        <div className="page-container ep-loading-state">
          Loading writer profile…
        </div>
      </main>
    );
  }

  if (error || !author) {
    return (
      <main className="editorial-main" id="main-content">
        <div className="page-container" style={{ paddingBlock: "4rem" }}>
          <section className="empty-state">
            <h1 className="empty-state__title">Writer not found</h1>
            <p className="empty-state__description">
              {error || "This author profile may have been removed."}
            </p>
            <div className="empty-state__actions">
              <Link
                className="btn-editorial btn-editorial-primary"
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

  const memberSince = formatMemberSince(author.createdAt);
  const gridLayout =
    posts.length === 2 || posts.length === 4 ? "two-up" : "three-up";

  return (
    <main className="editorial-main" id="main-content">
      <section className="profile-banner" aria-labelledby="author-profile-heading">
        <div className="page-container">
          <div className="profile-banner__layout">
            <div className="profile-banner__identity">
              <img
                className="profile-banner__avatar"
                src={author.profileImageURL || "/images/default.png"}
                alt={author.fullName}
                width={92}
                height={92}
                referrerPolicy="no-referrer"
              />
              <div className="profile-banner__copy">
                <p className="profile-banner__kicker">
                  {author.isEditorialAccount ? "Editorial Desk" : "Writer Profile"}
                </p>
                <h1 className="profile-banner__title" id="author-profile-heading">
                  {author.fullName}
                </h1>
                {author.bio?.trim() ? (
                  <p className="author-bio">{author.bio.trim()}</p>
                ) : author.isEditorialAccount ? (
                  <p className="profile-banner__description">
                    Thoughts on life, written by people living it. Curated
                    reflections alongside independent community writers.
                  </p>
                ) : null}
                <div className="profile-banner__meta">
                  <span>
                    {posts.length}{" "}
                    {posts.length === 1 ? "published writing" : "published writings"}
                  </span>
                  {memberSince && (
                    <>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <span>
                        {author.isEditorialAccount ? "Established" : "Joined"}{" "}
                        {memberSince}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="profile-banner__actions">
              {isOwner ? (
                <>
                  <Link
                    className="btn-editorial btn-editorial-primary"
                    to="/user/profile/edit"
                  >
                    Edit Profile
                  </Link>
                  <Link
                    className="btn-editorial btn-editorial-secondary"
                    to="/user/dashboard"
                  >
                    My Writings
                  </Link>
                </>
              ) : (
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to="/explore"
                >
                  Explore
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="author-stories-heading">
        <div className="page-container">
          <div className="home-section__header">
            <div className="editorial-section-heading">
              <p className="editorial-section-kicker">Published Archive</p>
              <h2 className="home-section__title" id="author-stories-heading">
                Published by {author.fullName}
              </h2>
            </div>
            <p className="home-section__meta">
              {posts.length} {posts.length === 1 ? "piece" : "pieces"}
            </p>
          </div>

          {posts.length > 0 ? (
            <div className="reading-grid" data-grid-layout={gridLayout}>
              {posts.map((story) => (
                <StoryCard
                  key={story._id}
                  story={story}
                  showAuthor={false}
                  onStoryUpdated={handleStoryUpdated}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3 className="empty-state__title">No published writings yet</h3>
              <p className="empty-state__description">
                {author.fullName} has not published any writings on Everyday
                Philosophy yet.
              </p>
              <div className="empty-state__actions">
                {isOwner ? (
                  <Link
                    className="btn-editorial btn-editorial-primary"
                    to="/blog/add-new"
                  >
                    Write
                  </Link>
                ) : (
                  <Link
                    className="btn-editorial btn-editorial-secondary"
                    to="/explore"
                  >
                    Explore Writings
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
