import React, { useEffect, useState } from 'react';
import { Film, Music2 } from 'lucide-react';
import type { FeedPostView, LanguageCode, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { FeedPostCard } from './FeedPostCard';

interface AuthorFeedListProps {
  authorUserId: string;
  authorAlias: string;
  currentUser?: UserAccount | null;
  language?: LanguageCode;
  activeMediaPostId?: string | null;
  onMediaPlayStart?: (postId: string) => void;
  onStopCatalogAudio?: () => void;
  onOpenAuth?: () => void;
  onSelectAuthor?: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onToast?: (msg: string) => void;
}

export const AuthorFeedList: React.FC<AuthorFeedListProps> = ({
  authorUserId,
  authorAlias,
  currentUser = null,
  language = 'es',
  activeMediaPostId = null,
  onMediaPlayStart,
  onStopCatalogAudio,
  onOpenAuth,
  onSelectAuthor,
  onToast,
}) => {
  const [posts, setPosts] = useState<FeedPostView[]>([]);
  const [loading, setLoading] = useState(true);
  const [localActivePostId, setLocalActivePostId] = useState<string | null>(null);

  useEffect(() => {
    if (!authorUserId) return;
    setLoading(true);
    apiFetch<{ posts: FeedPostView[] }>(
      `/api/feed?authorId=${encodeURIComponent(authorUserId)}&limit=20`
    )
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, [authorUserId, currentUser?.id]);

  const effectiveActiveId = onMediaPlayStart ? activeMediaPostId : localActivePostId;

  const handlePlayStart = (postId: string) => {
    if (onStopCatalogAudio) onStopCatalogAudio();
    if (onMediaPlayStart) {
      onMediaPlayStart(postId);
    } else {
      setLocalActivePostId(postId);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-white">
            Feed y Reels de {authorAlias}
          </h2>
        </div>
        <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
          {posts.length} {posts.length === 1 ? 'publicación' : 'publicaciones'}
        </span>
      </div>

      {loading ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-8 text-center text-xs text-[#94A3B8]">
          Cargando publicaciones de {authorAlias}...
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-8 text-center space-y-1.5">
          <Music2 className="mx-auto h-7 w-7 text-[#7C3AED]/40" aria-hidden="true" />
          <p className="text-sm font-medium text-white">
            {authorAlias} aún no ha publicado reels ni demos en el Feed.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {posts.map((post) => (
            <FeedPostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              language={language}
              isActivePlayback={effectiveActiveId === post.id}
              onStartPlayback={handlePlayStart}
              onOpenAuth={onOpenAuth || (() => {})}
              onSelectAuthor={onSelectAuthor || (() => {})}
              onPostUpdated={(updated) =>
                setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onPostDeleted={(id) =>
                setPosts((prev) => prev.filter((p) => p.id !== id))
              }
              onToast={onToast}
              compactProfileMode={true}
            />
          ))}
        </div>
      )}
    </div>
  );
};
