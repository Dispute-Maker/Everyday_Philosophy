import { Link } from "react-router-dom";

export function PrivacyPage() {
  return (
    <main className="editorial-main" id="main-content">
      <section className="ep-section" aria-labelledby="privacy-heading">
        <div className="page-container page-container--prose">
          <div className="ep-legal-card">
            <span className="ep-section-head__eyebrow">Legal &amp; Trust</span>
            <h1 className="ep-explore-header__title" id="privacy-heading">
              Privacy Policy
            </h1>
            <p>
              Everyday Philosophy keeps your personal account information
              private. Your email address and password credentials are used
              strictly for authentication and are never exposed on public author
              profiles, essays, or comments.
            </p>
            <h2>What We Store</h2>
            <p>
              When you register, we store your chosen real name, optional pen
              name, bio, profile image, and writings or drafts you explicitly
              save. Private drafts and saved bookmarks remain visible only to
              your signed-in account.
            </p>
            <h2>Community Safety &amp; Control</h2>
            <p>
              You can edit your profile, switch between real name and pen name
              attribution, move published essays back to draft, or delete your
              writings and comments at any time.
            </p>
            <div>
              <Link
                className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                to="/explore"
              >
                Back to Explore
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export function TermsPage() {
  return (
    <main className="editorial-main" id="main-content">
      <section className="ep-section" aria-labelledby="terms-heading">
        <div className="page-container page-container--prose">
          <div className="ep-legal-card">
            <span className="ep-section-head__eyebrow">Community Charter</span>
            <h1 className="ep-explore-header__title" id="terms-heading">
              Terms of Service
            </h1>
            <p>
              Everyday Philosophy is a space for reflective writing and
              grounded discussion about ordinary life. Contributors retain
              ownership of their essays and may edit or unpublish their work at
              any time.
            </p>
            <h2>Thoughtful Participation</h2>
            <p>
              Engage ideas honestly and respectfully. Harassment, spam, hate
              speech, impersonation, and deceptive claims are not welcome and
              may be reported by readers for moderation review.
            </p>
            <h2>Authentic Attribution</h2>
            <p>
              Write under your real name or a personal pen name. Starter essays
              published by the platform are openly labeled under the Editorial
              Desk.
            </p>
            <div>
              <Link
                className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                to="/explore"
              >
                Back to Explore
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export function ContactPage() {
  return (
    <main className="editorial-main" id="main-content">
      <section className="ep-section" aria-labelledby="contact-heading">
        <div className="page-container page-container--prose">
          <div className="ep-legal-card">
            <span className="ep-section-head__eyebrow">Get in Touch</span>
            <h1 className="ep-explore-header__title" id="contact-heading">
              Contact Everyday Philosophy
            </h1>
            <p>
              Have a question about an essay, a moderation concern, or feedback
              on the reading and writing experience?
            </p>
            <h2>Editorial &amp; Reader Support</h2>
            <p>
              To flag an inappropriate essay or comment directly, use the Report
              action on any published page or discussion thread so our
              moderation team can review it in context.
            </p>
            <p>
              For general editorial inquiries, reach the Editorial Desk at{" "}
              <a href="mailto:editorial@everydayphilosophy.org">
                editorial@everydayphilosophy.org
              </a>
              .
            </p>
            <div>
              <Link
                className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                to="/explore"
              >
                Browse Writings
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
