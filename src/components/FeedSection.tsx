import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Disc3,
  Film,
  Music2,
  Plus,
  Users,
  X,
} from 'lucide-react';
import type { FeedPostView, LanguageCode, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { getTranslations } from '../utils/i18n';
import { FeedComposerModal } from './FeedComposerModal';
import { FeedPostCard } from './FeedPostCard';
import { ReelsViewer } from './ReelsViewer';

type FeedTab = 'all' | 'reels' | 'audio' | 'following';

interface FeedSectionProps {
  currentUser: UserAccount | null;
  language: LanguageCode;
  focusedPostId?: string | null;
  onClearFocusedPost?: () => void;
  onOpenAuth: () => void;
  onOpenSaved: () => void;
  onSelectAuthor: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onStopCatalogAudio: () => void;
  activeMediaPostId: string | null;
  onMediaPlayStart: (postId: string) => void;
  onToast?: (msg: string) => void;
}

const PAGE_LIMIT = 8;

export const FeedSection: React.FC<FeedSectionProps> = ({
  currentUser,
  language,
  focusedPostId,
  onClearFocusedPost,
  onOpenAuth,
  onOpenSaved,
  onSelectAuthor,
  onStopCatalogAudio,
  activeMediaPostId,
  onMediaPlayStart,
  onToast,
}) => {
  const t = getTranslations(language);
  const [tab, setTab] = useState<FeedTab>('all');
  const [posts, setPosts] = useState<FeedPostView[]>([]);
  const [focusedPost, setFocusedPost] = useState<FeedPostView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const [reelsFullscreen, setReelsFullscreen] = useState(false);
  const [reelsModalPostId, setReelsModalPostId] = useState<string | null>(null);

  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const fetchFeedPage = useCallback(
    async (offset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await apiFetch<{
          posts: FeedPostView[];
          total: number;
          hasMore: boolean;
        }>(`/api/feed?tab=${encodeURIComponent(tab)}&offset=${offset}&limit=${PAGE_LIMIT}`);

        setTotal(res.total || 0);
        setHasMore(Boolean(res.hasMore));
        setPosts((prev) => {
          if (!append) return res.posts || [];
          const existingIds = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const item of res.posts || []) {
            if (!existingIds.has(item.id)) merged.push(item);
          }
          return merged;
        });
      } catch {
        if (!append) setPosts([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [tab, currentUser?.id]
  );

  useEffect(() => {
    fetchFeedPage(0, false);
  }, [fetchFeedPage]);

  useEffect(() => {
    if (!focusedPostId) {
      setFocusedPost(null);
      return;
    }
    apiFetch<{ post: FeedPostView }>(`/api/feed/${encodeURIComponent(focusedPostId)}`)
      .then((res) => setFocusedPost(res.post))
      .catch(() => setFocusedPost(null));
  }, [focusedPostId, currentUser?.id]);

  // Progressive infinite scroll
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || !hasMore || loadingMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingMore) {
          fetchFeedPage(posts.length, true);
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, posts.length, fetchFeedPage]);

  // Live background polling for videos currently being optimized to MP4 (H.264 + AAC)
  const processingPostIdsKey = [
    ...(focusedPost && focusedPost.processingStatus === 'processing' ? [focusedPost.id] : []),
    ...posts.filter((p) => p.processingStatus === 'processing').map((p) => p.id),
  ].join(',');

  useEffect(() => {
    if (!processingPostIdsKey) return;
    const ids = Array.from(new Set(processingPostIdsKey.split(',').filter(Boolean)));
    const timer = window.setInterval(async () => {
      for (const pid of ids) {
        try {
          const res = await apiFetch<{ post: FeedPostView }>(`/api/feed/${encodeURIComponent(pid)}`);
          const updated = res.post;
          setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setFocusedPost((prev) => (prev && prev.id === updated.id ? updated : prev));
          if (updated.processingStatus === 'ready' && onToast) {
            onToast('¡Video optimizado a MP4 HD y listo para reproducirse!');
          }
        } catch {
          // ignore transient poll errors
        }
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [processingPostIdsKey, onToast]);

  const handleStartPlayback = useCallback(
    (postId: string) => {
      onStopCatalogAudio();
      onMediaPlayStart(postId);
    },
    [onStopCatalogAudio, onMediaPlayStart]
  );

  const handlePostUpdated = (updated: FeedPostView) => {
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (focusedPost?.id === updated.id) setFocusedPost(updated);
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setTotal((prev) => Math.max(0, prev - 1));
    if (focusedPost?.id === postId) {
      setFocusedPost(null);
      if (onClearFocusedPost) onClearFocusedPost();
    }
    if (reelsModalPostId === postId) {
      setReelsModalPostId(null);
    }
  };

  const handlePublished = (created: FeedPostView) => {
    setPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setTotal((prev) => prev + 1);
    if (onToast) {
      onToast(
        created.processingStatus === 'processing'
          ? '¡Publicado! Optimizando video a MP4 HD en segundo plano...'
          : '¡Publicación gratuita compartida en el Feed / Reels!'
      );
    }
  };

  const visiblePosts = focusedPost
    ? [focusedPost, ...posts.filter((p) => p.id !== focusedPost.id)]
    : posts;
  const videoReelsPosts = visiblePosts.filter((p) => p.mediaType === 'video');

  return (
    <section
      className={`mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 ${
        tab === 'reels' ? 'max-w-5xl' : 'max-w-4xl'
      }`}
    >
      {/* Studio Social Header */}
      <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#141122] via-[#111118] to-[#0E131D] p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-emerald-300">{t.feed.eyebrow}</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {t.feed.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
              {t.feed.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onOpenAuth();
                  return;
                }
                onOpenSaved();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-[#171724] px-3.5 text-xs font-medium text-[#E2E8F0] hover:border-[#F59E0B]/60 hover:text-white transition-colors cursor-pointer"
            >
              <Bookmark className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
              <span>{t.feed.savedShortcut}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onOpenAuth();
                  return;
                }
                setComposerOpen(true);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#6D28D9] transition-colors shadow-lg cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.feed.createPost}</span>
            </button>
          </div>
        </div>

        {/* Feed Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.06]">
          {[
            { id: 'all' as FeedTab, label: t.feed.tabAll, icon: Disc3 },
            { id: 'reels' as FeedTab, label: t.feed.tabReels, icon: Film },
            { id: 'audio' as FeedTab, label: t.feed.tabAudio, icon: Music2 },
            { id: 'following' as FeedTab, label: t.feed.tabFollowing, icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'following' && !currentUser) {
                    onOpenAuth();
                    return;
                  }
                  setTab(item.id);
                }}
                className={`inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-[#161622] text-[#94A3B8] hover:text-white border border-white/[0.06]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <span className="ml-auto font-mono text-[11px] text-[#64748B] tabular-nums">
            {total} {total === 1 ? 'publicación' : 'publicaciones'}
          </span>
        </div>
      </div>

      {/* Shared / Highlighted Post Banner */}
      {focusedPost && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7C3AED]/50 bg-[#18132B] px-4 py-2.5 text-xs text-[#DDD6FE]">
          <span className="inline-flex items-center gap-2">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Mostrando publicación seleccionada</span>
          </span>
          {onClearFocusedPost && (
            <button
              type="button"
              onClick={onClearFocusedPost}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#12121A] px-2.5 py-1 text-[11px] text-white hover:border-[#7C3AED] cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Ver feed normal</span>
            </button>
          )}
        </div>
      )}

      {/* Feed Stream */}
      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center text-sm text-[#94A3B8]">
          {t.feed.loadingMore}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7C3AED]/40 bg-[#7C3AED]/15">
            <Music2 className="h-6 w-6 text-[#A78BFA]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-white">
              {t.feed.emptyTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto">
              {tab === 'following' ? t.feed.emptyFollowingDesc : t.feed.emptyDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!currentUser) onOpenAuth();
              else setComposerOpen(true);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{t.feed.createPost}</span>
          </button>
        </div>
      ) : tab === 'reels' ? (
        <ReelsViewer
          posts={videoReelsPosts}
          initialPostId={focusedPost?.mediaType === 'video' ? focusedPost.id : undefined}
          currentUser={currentUser}
          language={language}
          isFullscreen={reelsFullscreen}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={() => fetchFeedPage(posts.length, true)}
          onToggleFullscreen={(next) => setReelsFullscreen(next)}
          onCloseFullscreen={() => setReelsFullscreen(false)}
          onStartPlayback={handleStartPlayback}
          activeMediaPostId={activeMediaPostId}
          onOpenAuth={onOpenAuth}
          onSelectAuthor={onSelectAuthor}
          onPostUpdated={handlePostUpdated}
          onPostDeleted={handlePostDeleted}
          onToast={onToast}
        />
      ) : (
        <div className="space-y-6">
          {visiblePosts.map((post) => (
            <FeedPostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              language={language}
              isActivePlayback={activeMediaPostId === post.id}
              onStartPlayback={handleStartPlayback}
              onOpenAuth={onOpenAuth}
              onSelectAuthor={onSelectAuthor}
              onPostUpdated={handlePostUpdated}
              onPostDeleted={handlePostDeleted}
              onToast={onToast}
              onOpenReelsModal={(postId) => setReelsModalPostId(postId)}
              highlight={focusedPost?.id === post.id}
            />
          ))}

          <div ref={loadMoreSentinelRef} className="py-2 text-center">
            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => fetchFeedPage(posts.length, true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-[#151521] px-5 text-xs font-medium text-white hover:border-[#7C3AED] disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? t.feed.loadingMore : t.feed.loadMore}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Immersive Reels Modal launched from any video in Todos / Siguiendo */}
      {reelsModalPostId && videoReelsPosts.length > 0 && tab !== 'reels' && (
        <ReelsViewer
          posts={videoReelsPosts}
          initialPostId={reelsModalPostId}
          currentUser={currentUser}
          language={language}
          isFullscreen={true}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={() => fetchFeedPage(posts.length, true)}
          onCloseFullscreen={() => setReelsModalPostId(null)}
          onStartPlayback={handleStartPlayback}
          activeMediaPostId={activeMediaPostId}
          onOpenAuth={onOpenAuth}
          onSelectAuthor={onSelectAuthor}
          onPostUpdated={handlePostUpdated}
          onPostDeleted={handlePostDeleted}
          onToast={onToast}
        />
      )}

      <FeedComposerModal
        isOpen={composerOpen}
        language={language}
        onClose={() => setComposerOpen(false)}
        onPublished={handlePublished}
      />
    </section>
  );
};
