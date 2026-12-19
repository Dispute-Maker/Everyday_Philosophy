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

  constructor(message: string, status: number, redirectTo?: string) {
    super(message);
    this.status = status;
    this.redirectTo = redirectTo;
  }
}

const REQUEST_TIMEOUT_MS = 25000;

let unauthorizedHandler: ((url: string) => void) | null = null;

export function setUnauthorizedHandler(handler: ((url: string) => void) | null) {
  unauthorizedHandler = handler;
}

function shouldNotifyUnauthorized(url: string): boolean {
  if (!url) return false;
  if (
    url.startsWith("/api/auth/signin") ||
    url.startsWith("/api/auth/signup") ||
    url.startsWith("/api/auth/logout") ||
    url.startsWith("/api/auth/forgot-password") ||
    url.startsWith("/api/auth/reset-password")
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
      unauthorizedHandler?.(url);
    }
    const message =
      (payload && typeof payload.error === "string" && payload.error) ||
      `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload?.redirectTo);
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

  requestPasswordReset(email: string) {
    return request<{ ok: boolean; message: string }>(
      "/api/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      }
    );
  },

  validatePasswordResetToken(token: string) {
    return request<{ valid: boolean }>(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`
    );
  },

  resetPassword(token: string, newPassword: string) {
    return request<{ ok: boolean; message: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({ token, newPassword }),
      }
    );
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
