import React, { useEffect, useState } from 'react';
import { Film, LayoutGrid, List, Music2, Play, Sparkles } from 'lucide-react';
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
  const [viewMode, setViewMode] = useState<'grid' | 'feed'>('grid');
  const [selectedGridPostId, setSelectedGridPostId] = useState<string | null>(null);

  // Automatically record profile visit respecting mutual consent
  useEffect(() => {
    if (authorUserId && currentUser && currentUser.id !== authorUserId) {
      apiFetch(`/api/profile/visits/record/${encodeURIComponent(authorUserId)}`, {
        method: 'POST',
      }).catch(() => {});
    }
  }, [authorUserId, currentUser?.id]);

  useEffect(() => {
    if (!authorUserId) return;
    setLoading(true);
    apiFetch<{ posts: FeedPostView[] }>(
      `/api/feed?authorId=${encodeURIComponent(authorUserId)}&limit=30`
    )
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, [authorUserId, currentUser?.id]);

  const processingIdsKey = posts
    .filter((p) => p.processingStatus === 'processing')
    .map((p) => p.id)
    .join(',');

  useEffect(() => {
    if (!processingIdsKey) return;
    const ids = processingIdsKey.split(',').filter(Boolean);
    const timer = window.setInterval(async () => {
      for (const pid of ids) {
        try {
          const res = await apiFetch<{ post: FeedPostView }>(`/api/feed/${encodeURIComponent(pid)}`);
          setPosts((prev) => prev.map((p) => (p.id === res.post.id ? res.post : p)));
        } catch {
          // ignore transient poll errors
        }
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [processingIdsKey]);

  const effectiveActiveId = onMediaPlayStart ? activeMediaPostId : localActivePostId;

  const handlePlayStart = (postId: string) => {
    if (onStopCatalogAudio) onStopCatalogAudio();
    if (onMediaPlayStart) {
      onMediaPlayStart(postId);
    } else {
      setLocalActivePostId(postId);
    }
  };

  const handleThumbnailClick = (postId: string) => {
    setSelectedGridPostId(postId);
    setViewMode('feed');
    handlePlayStart(postId);
    // Smooth scroll down slightly to the post
    setTimeout(() => {
      const el = document.getElementById(`post-${postId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  return (
    <div className="space-y-4">
      {/* Header with View Toggle (TikTok Grid vs Full Feed) */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
          <h2 className="font-display text-lg sm:text-xl font-semibold text-white">
            Feed y Reels de {authorAlias}
          </h2>
          <span className="hidden sm:inline font-mono text-xs text-[#94A3B8] tabular-nums">
            ({posts.length})
          </span>
        </div>

        {/* Layout Switcher (Grid vs Feed) */}
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#12121C] p-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            title="Cuadrícula con reproducciones (Estilo TikTok)"
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-[#7C3AED] text-white shadow-sm'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reels</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('feed')}
            title="Lista detallada del Feed"
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              viewMode === 'feed'
                ? 'bg-[#7C3AED] text-white shadow-sm'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Feed</span>
          </button>
        </div>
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
      ) : viewMode === 'grid' ? (
        /* TikTok-Style Video Thumbnail Grid with High-Contrast View Count Badge */
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
          {posts.map((post) => {
            const hasVideo = post.mediaType === 'video';
            const displayCover = post.coverUrl || (post.mediaType === 'audio' ? null : post.mediaUrl);
            return (
              <div
                key={post.id}
                onClick={() => handleThumbnailClick(post.id)}
                className="group relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-black border border-white/10 shadow-lg cursor-pointer transition-transform duration-200 hover:scale-[1.02] hover:border-[#7C3AED]/70"
              >
                {/* Thumbnail Poster / Media */}
                {displayCover ? (
                  <img
                    src={displayCover}
                    alt={post.title || post.authorAlias}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#161624] via-[#0E0E18] to-black p-4 text-center">
                    <Music2 className="h-8 w-8 text-[#A78BFA]/50 mb-2" />
                    <p className="line-clamp-2 text-xs font-semibold text-white/90">
                      {post.title || post.categoryTag}
                    </p>
                  </div>
                )}

                {/* Top media badge (Video or Audio) */}
                <div className="absolute top-2 right-2 z-10 rounded-md bg-black/60 px-1.5 py-0.5 backdrop-blur-md border border-white/10">
                  {hasVideo ? (
                    <Film className="h-3 w-3 text-white drop-shadow" />
                  ) : (
                    <Music2 className="h-3 w-3 text-[#A78BFA] drop-shadow" />
                  )}
                </div>

                {/* Dark Gradient Overlay for optimal badge contrast */}
                <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />

                {/* BOTTOM-LEFT REAL VIEWS COUNTER (TIKTOK STYLE: ▶ 464, ▶ 746) */}
                <div className="absolute bottom-2.5 left-2.5 z-20 flex items-center gap-1.5 text-white font-bold drop-shadow-[0_1.5px_3px_rgba(0,0,0,0.95)]">
                  <Play className="h-3.5 w-3.5 fill-white text-white drop-shadow" />
                  <span className="font-mono text-xs sm:text-sm font-extrabold tracking-wide text-white drop-shadow-[0_1px_2px_rgba(0,0,0,1)] tabular-nums">
                    {post.viewsCount || 0}
                  </span>
                </div>

                {/* Likes counter bottom-right preview */}
                <div className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1 text-white/80 text-[11px] font-medium drop-shadow">
                  <span>🎵</span>
                  <span className="font-mono tabular-nums">{post.likesCount || 0}</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Full Post Cards Feed View */
        <div className="grid grid-cols-1 gap-5">
          {posts.map((post) => (
            <div key={post.id} id={`post-${post.id}`}>
              <FeedPostCard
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
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
