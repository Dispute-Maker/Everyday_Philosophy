export interface AuthorSummary {
  _id: string | null;
  fullName: string;
  penName?: string;
  preferredAuthorIdentity?: "real" | "pen";
  displayAuthorName?: string;
  bio?: string;
  profileImageURL: string;
  isEditorialAccount?: boolean;
  createdAt?: string | null;
}

export interface AuthUser {
  _id: string;
  fullName: string;
  penName: string;
  preferredAuthorIdentity: "real" | "pen";
  email: string;
  bio: string;
  profileImageURL: string;
  role: "USER" | "ADMIN";
  authProvider?: "local" | "google";
  createdAt?: string | null;
}

export interface TagSummary {
  label: string;
  slug: string;
}

export interface PostSummary {
  _id: string;
  title: string;
  body?: string;
  topic: string;
  topicSlug: string;
  tags: TagSummary[];
  excerpt: string;
  readTime?: string | null;
  coverImageURL: string;
  coverImageAlt: string;
  authorIdentity: "real" | "pen";
  displayAuthorName: string;
  isEditorial: boolean;
  status: "draft" | "published";
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: AuthorSummary;
  upvotes: number;
  downvotes: number;
  score: number;
  userVote: -1 | 0 | 1;
  commentCount: number;
  likeCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
}

export interface CommentItem {
  _id: string;
  content: string;
  blogId: string;
  parentCommentId: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: AuthorSummary;
  replies?: CommentItem[];
}

export interface ProfileCommentItem {
  _id: string;
  content: string;
  blogId: string;
  parentCommentId: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: AuthorSummary;
  blog: {
    _id: string;
    title: string;
    topic: string;
    topicSlug: string;
  };
}

export interface ThemeItem {
  slug: string;
  label: string;
  description?: string;
  count: number;
  primaryCount?: number;
  isCanonical?: boolean;
}

export interface DirectoryAuthor {
  _id: string;
  fullName: string;
  profileImageURL: string;
  isEditorialAccount: boolean;
  storyCount: number;
  totalScore: number;
}

export interface PostsListResponse {
  posts: PostSummary[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
  nextCursor?: string | null;
  sort: "recommended" | "newest" | "popular" | "top";
  activeTopicSlug: string;
  query: string;
  topics: ThemeItem[];
  popularThemes?: ThemeItem[];
  featuredPosts?: PostSummary[];
  canonicalThemes: Array<{ slug: string; label: string; description: string }>;
  featuredAuthors: DirectoryAuthor[];
}

export interface ReportItem {
  _id: string;
  targetType: "post" | "comment";
  targetId: string;
  blogId: string;
  reason: string;
  details: string;
  status: "pending" | "resolved" | "dismissed";
  resolutionNote: string;
  createdAt: string;
  reviewedAt?: string | null;
  reporterId?: { _id: string; fullName: string } | null;
  reviewedBy?: { _id: string; fullName: string } | null;
  targetPreview: string;
  targetExists: boolean;
  targetAuthorName: string;
}
