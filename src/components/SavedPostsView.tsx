import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, Lock, X } from 'lucide-react';
import type { FeedPostView, LanguageCode, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { getTranslations } from '../utils/i18n';
import { FeedPostCard } from './FeedPostCard';

interface SavedPostsViewProps {
  currentUser: UserAccount | null;
  language: LanguageCode;
  onBack: () => void;
  onCloseToHome: () => void;
  onOpenAuth: () => void;
  onSelectAuthor: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onStopCatalogAudio: () => void;
  activeMediaPostId: string | null;
  onMediaPlayStart: (postId: string) => void;
  onToast?: (msg: string) => void;
}

export const SavedPostsView: React.FC<SavedPostsViewProps> = ({
  currentUser,
  language,
  onBack,
  onCloseToHome,
  onOpenAuth,
  onSelectAuthor,
  onStopCatalogAudio,
  activeMediaPostId,
  onMediaPlayStart,
  onToast,
}) => {
  const t = getTranslations(language);
  const [posts, setPosts] = useState<FeedPostView[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setPosts([]);
      return;
    }
    setLoading(true);
    apiFetch<{ posts: FeedPostView[] }>('/api/feed/saved')
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, [currentUser?.id]);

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

  return (
    <section className="mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141420] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t.feed.backToFeed}</span>
        </button>

        <button
          type="button"
          onClick={onCloseToHome}
          aria-label="Salir de guardados"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141420] px-3 py-2 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Cerrar</span>
        </button>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-5 sm:p-6 space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#F59E0B]">
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          <span>Colección privada</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-white">{t.feed.savedTitle}</h1>
        <p className="text-xs sm:text-sm text-[#94A3B8]">{t.feed.savedSubtitle}</p>
      </div>

      {!currentUser ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center space-y-4">
          <Lock className="mx-auto h-10 w-10 text-[#7C3AED]" aria-hidden="true" />
          <p className="text-sm text-[#CBD5E1]">
            Inicia sesión para consultar tus publicaciones guardadas de forma privada.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex h-10 items-center rounded-xl bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            {t.nav.signIn}
          </button>
        </div>
      ) : loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center text-sm text-[#94A3B8]">
          {t.feed.loadingMore}
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center space-y-3">
          <Bookmark className="mx-auto h-10 w-10 text-[#F59E0B]/40" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-white">
            {t.feed.savedEmptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto">
            {t.feed.savedEmptyDesc}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 items-center rounded-xl bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            {t.feed.backToFeed}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {posts.map((post) => (
            <FeedPostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              language={language}
              isActivePlayback={activeMediaPostId === post.id}
              onStartPlayback={(id) => {
                onStopCatalogAudio();
                onMediaPlayStart(id);
              }}
              onOpenAuth={onOpenAuth}
              onSelectAuthor={onSelectAuthor}
              onPostUpdated={(updated) => {
                if (!updated.savedByMe) {
                  setPosts((prev) => prev.filter((p) => p.id !== updated.id));
                } else {
                  setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                }
              }}
              onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              onToast={onToast}
            />
          ))}
        </div>
      )}
    </section>
  );
};
