import type {
  AuthUser,
  CommentItem,
  PostSummary,
  PostsListResponse,
  ProfileCommentItem,
  ReportItem,
  ThemeItem,
} from "../types";

export class ApiError extends Error {
  status: number;
  redirectTo?: string;
  code?: string;

  constructor(message: string, status: number, redirectTo?: string, code?: string) {
    super(message);
    this.status = status;
    this.redirectTo = redirectTo;
    this.code = code;
  }
}

const REQUEST_TIMEOUT_MS = 25000;

export type UnauthorizedInfo = { url: string; status: number };

let unauthorizedHandler: ((info: UnauthorizedInfo) => void) | null = null;

export function setUnauthorizedHandler(
  handler: ((info: UnauthorizedInfo) => void) | null
) {
  unauthorizedHandler = handler;
}

function shouldNotifyUnauthorized(url: string): boolean {
  if (!url) return false;
  if (
    url.startsWith("/api/auth/me") ||
    url.startsWith("/api/auth/signin") ||
    url.startsWith("/api/auth/signup") ||
    url.startsWith("/api/auth/google") ||
    url.startsWith("/api/auth/forgot-password") ||
    url.startsWith("/api/auth/reset-password") ||
    url.startsWith("/api/auth/logout")
  ) {
    return false;
  }
  return true;
}

async function request<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  headers.set("X-Requested-With", "XMLHttpRequest");

  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : null;

  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "include",
      cache: "no-store",
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("The request timed out. Please try again.", 408);
    }
    throw new ApiError(
      "Network connection error. Please check your connection and try again.",
      0
    );
  } finally {
    if (timer !== null && typeof window !== "undefined") {
      window.clearTimeout(timer);
    }
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 401 && shouldNotifyUnauthorized(url)) {
      unauthorizedHandler?.({ url, status: response.status });
    }
    const message =
      (payload && typeof payload.error === "string" && payload.error) ||
      (response.status === 413
        ? "This upload is too large. Please choose an image under 4 MB."
        : response.status === 503
          ? "The database is temporarily unavailable. Please try again in a moment."
          : `Request failed (${response.status})`);
    throw new ApiError(
      message,
      response.status,
      payload?.redirectTo,
      typeof payload?.code === "string" ? payload.code : undefined
    );
  }

  return payload as T;
}

export const api = {
  getMe() {
    return request<{ user: AuthUser | null }>("/api/auth/me");
  },

  signup(data: { fullName: string; email: string; password: string }) {
    return request<{ user: AuthUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  signin(data: { email: string; password: string }) {
    return request<{ user: AuthUser }>("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  logout() {
    return request<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
    });
  },

  getGoogleLinkStatus() {
    return request<{
      pending: boolean;
      expired?: boolean;
      email?: string;
      next?: string;
      expiresAt?: number;
    }>("/api/auth/google/link/status");
  },

  linkGoogleAccount(password: string) {
    return request<{
      ok: boolean;
      linked: boolean;
      next: string;
      user: AuthUser;
    }>("/api/auth/google/link", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
  },

  cancelGoogleLink() {
    return request<{ ok: boolean }>("/api/auth/google/link/cancel", {
      method: "POST",
    });
  },

  requestPasswordReset(payload: {
    email: string;
    link?: "google";
    next?: string;
  }) {
    return request<{ ok: boolean; message: string }>(
      "/api/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  validatePasswordResetToken(token: string) {
    return request<{
      valid: boolean;
      email?: string;
      canResumeGoogleLink?: boolean;
      next?: string;
      error?: string;
    }>(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`);
  },

  resetPassword(payload: {
    token: string;
    newPassword: string;
    resumeGoogleLink?: boolean;
  }) {
    return request<{
      ok: boolean;
      passwordReset: boolean;
      linked: boolean;
      canResumeGoogleLink?: boolean;
      next?: string;
      user?: AuthUser;
      error?: string;
    }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getPosts(params: {
    sort?: string;
    topic?: string;
    q?: string;
    page?: number;
    limit?: number;
  }) {
    const search = new URLSearchParams();
    if (params.sort) search.set("sort", params.sort);
    if (params.topic) search.set("topic", params.topic);
    if (params.q) search.set("q", params.q);
    if (params.page) search.set("page", String(params.page));
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return request<PostsListResponse>(`/api/posts${qs ? `?${qs}` : ""}`);
  },

  getThemes() {
    return request<{
      themes: ThemeItem[];
      canonicalThemes: Array<{ slug: string; label: string; description: string }>;
      totalPosts: number;
    }>("/api/posts/themes");
  },

  getPost(id: string) {
    return request<{
      post: PostSummary;
      comments: CommentItem[];
      commentCount: number;
      relatedPosts: PostSummary[];
      isOwner: boolean;
    }>(`/api/posts/${encodeURIComponent(id)}`);
  },

  createPost(formData: FormData) {
    return request<{ post: PostSummary }>("/api/posts", {
      method: "POST",
      body: formData,
    });
  },

  updatePost(id: string, formData: FormData) {
    return request<{ post: PostSummary }>(
      `/api/posts/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: formData,
      }
    );
  },

  updatePostStatus(id: string, status: "draft" | "published") {
    return request<{ post: PostSummary }>(
      `/api/posts/${encodeURIComponent(id)}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
  },

  deletePost(id: string) {
    return request<{ ok: boolean; id: string }>(
      `/api/posts/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      }
    );
  },

  votePost(id: string, direction: "up" | "down" | "none") {
    return request<{
      upvotes: number;
      downvotes: number;
      score: number;
      userVote: -1 | 0 | 1;
    }>(`/api/posts/${encodeURIComponent(id)}/vote`, {
      method: "PUT",
      body: JSON.stringify({ direction }),
    });
  },

  addBookmark(id: string) {
    return request<{ bookmarked: boolean; bookmarkCount: number }>(
      `/api/posts/${encodeURIComponent(id)}/bookmark`,
      { method: "POST" }
    );
  },

  removeBookmark(id: string) {
    return request<{ bookmarked: boolean; bookmarkCount: number }>(
      `/api/posts/${encodeURIComponent(id)}/bookmark`,
      { method: "DELETE" }
    );
  },

  getComments(postId: string) {
    return request<{ comments: CommentItem[]; totalCount: number }>(
      `/api/posts/${encodeURIComponent(postId)}/comments`
    );
  },

  postComment(postId: string, content: string, parentCommentId?: string | null) {
    return request<{ comment: CommentItem }>(
      `/api/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: "POST",
        body: JSON.stringify({
          content,
          parentCommentId: parentCommentId || null,
        }),
      }
    );
  },

  editComment(commentId: string, content: string) {
    return request<{ comment: CommentItem }>(
      `/api/comments/${encodeURIComponent(commentId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ content }),
      }
    );
  },

  deleteComment(commentId: string) {
    return request<{ ok: boolean; deletedCount: number }>(
      `/api/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" }
    );
  },

  getMyWritings() {
    return request<{
      published: PostSummary[];
      drafts: PostSummary[];
      bookmarkCount: number;
    }>("/api/me/writings");
  },

  getMyBookmarks() {
    return request<{ posts: PostSummary[] }>("/api/me/bookmarks");
  },

  updateProfile(formData: FormData) {
    return request<{ user: AuthUser }>("/api/me/profile", {
      method: "PATCH",
      body: formData,
    });
  },

  updatePassword(payload: { currentPassword: string; newPassword: string }) {
    return request<{ ok: boolean }>("/api/me/password", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  getUserProfile(id: string) {
    return request<{
      author: {
        _id: string;
        fullName: string;
        penName?: string;
        preferredAuthorIdentity?: "real" | "pen";
        displayAuthorName: string;
        bio: string;
        profileImageURL: string;
        createdAt: string | null;
        isEditorialAccount: boolean;
      };
      posts: PostSummary[];
      comments: ProfileCommentItem[];
      savedPosts: PostSummary[];
      upvotedPosts: PostSummary[];
      downvotedPosts: PostSummary[];
      draftCount: number;
      isOwner: boolean;
    }>(`/api/users/${encodeURIComponent(id)}`);
  },

  submitReport(payload: {
    targetType: "post" | "comment";
    targetId: string;
    reason: string;
    details?: string;
  }) {
    return request<{ report: { _id: string } }>("/api/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getAdminReports(status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return request<{ reports: ReportItem[] }>(`/api/admin/reports${qs}`);
  },

  resolveAdminReport(
    id: string,
    payload: {
      status: "resolved" | "dismissed";
      resolutionNote?: string;
      removeTarget?: boolean;
    }
  ) {
    return request<{ report: ReportItem }>(
      `/api/admin/reports/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },
};
