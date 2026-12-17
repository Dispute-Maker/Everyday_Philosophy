import type { PostSummary } from "../types";
import { FeedEntryCard } from "./FeedEntryCard";

interface StoryCardProps {
  story: PostSummary;
  showAuthor?: boolean;
  variant?: "default" | "lead";
  onStoryUpdated?: (storyId: string, patch: Partial<PostSummary>) => void;
  onUnbookmarked?: (storyId: string) => void;
}

export function StoryCard({
  story,
  showAuthor = true,
  variant = "default",
  onStoryUpdated,
  onUnbookmarked,
}: StoryCardProps) {
  return (
    <FeedEntryCard
      story={story}
      showAuthor={showAuthor}
      excerptLimit={variant === "lead" ? 260 : 210}
      onStoryUpdated={onStoryUpdated}
      onUnbookmarked={onUnbookmarked}
    />
  );
}
