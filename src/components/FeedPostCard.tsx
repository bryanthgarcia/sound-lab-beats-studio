import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CornerDownRight,
  Disc3,
  Edit3,
  Film,
  Flag,
  Loader2,
  Maximize2,
  MessageCircle,
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  FeedComment,
  FeedPostView,
  LanguageCode,
  UserAccount,
} from '../types';
import { apiFetch } from '../utils/api';
import {
  getPreferredMediaMuted,
  getPreferredMediaVolume,
  setPreferredMediaMuted,
  setPreferredMediaVolume,
} from '../utils/audioEngine';
import { getTranslations } from '../utils/i18n';
import { ArtistBadge } from './ArtistBadge';
import { MusicNotesBurst, BurstEvent, createBurstEvent } from './MusicNotesBurst';

interface FeedPostCardProps {
  post: FeedPostView;
  currentUser: UserAccount | null;
  language: LanguageCode;
  isActivePlayback: boolean;
  onStartPlayback: (postId: string) => void;
  onOpenAuth: () => void;
  onSelectAuthor: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onPostUpdated: (updated: FeedPostView) => void;
  onPostDeleted: (postId: string) => void;
  onToast?: (msg: string) => void;
  onOpenReelsModal?: (postId: string) => void;
  highlight?: boolean;
  compactProfileMode?: boolean;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatRelativeDate(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) {
    return language === 'en' ? 'Just now' : language === 'pt' ? 'Agora' : 'Ahora';
  }
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return language === 'en' ? `${mins}m ago` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return language === 'en' ? `${hrs}h ago` : `${hrs}h`;
  }
  const days = Math.floor(hrs / 24);
  if (days < 7) {
    return language === 'en' ? `${days}d ago` : `${days}d`;
  }
  return date.toLocaleDateString();
}

export const FeedPostCard: React.FC<FeedPostCardProps> = ({
  post,
  currentUser,
  language,
  isActivePlayback,
  onStartPlayback,
  onOpenAuth,
  onSelectAuthor,
  onPostUpdated,
  onPostDeleted,
  onToast,
  onOpenReelsModal,
  highlight = false,
  compactProfileMode = false,
}) => {
  const t = getTranslations(language);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [isPlayingMedia, setIsPlayingMedia] = useState(false);
  const [isBufferingMedia, setIsBufferingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaCurrentSec, setMediaCurrentSec] = useState(0);
  const [mediaDurationSec, setMediaDurationSec] = useState(post.durationSec || 0);
  const [volume, setVolume] = useState(() => getPreferredMediaVolume(0.8));
  const [isMuted, setIsMuted] = useState(() => getPreferredMediaMuted(false));
  const mediaRetryCountRef = useRef(0);

  // Musical notes burst animation on double/triple tap (NO HEARTS)
  const [bursts, setBursts] = useState<BurstEvent[]>([]);
  const lastTapTimeRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const isHolding2XRef = useRef<boolean>(false);
  const viewRecordedRef = useRef<boolean>(false);

  // 2X Speed on lateral hold state
  const [isSpeed2X, setIsSpeed2X] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const pressStartXRef = useRef<number>(0);
  const pressStartYRef = useRef<number>(0);
  const isHoldingLeftOrRightRef = useRef(false);

  // Interactions
  const [likeBusy, setLikeBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(highlight);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<FeedComment | null>(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Edit & Delete
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title || '');
  const [editDesc, setEditDesc] = useState(post.description || '');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Reporting
  const [reportTarget, setReportTarget] = useState<{
    type: 'post' | 'comment';
    commentId?: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('Contenido inapropiado o spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const isPostAuthor = Boolean(currentUser && currentUser.id === post.authorUserId);
  const isOwnerOrAdmin = Boolean(
    currentUser && (currentUser.role === 'OWNER' || currentUser.role === 'admin')
  );

  // Enforce single active media playback globally across the app
  useEffect(() => {
    if (!isActivePlayback) {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      setIsPlayingMedia(false);
    }
  }, [isActivePlayback]);

  useEffect(() => {
    mediaRetryCountRef.current = 0;
    setMediaError(null);
  }, [post.mediaUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.setAttribute('webkit-playsinline', 'true');
      vid.setAttribute('x5-playsinline', 'true');
    }
  }, [post.mediaUrl, post.processingStatus, mediaError]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = isMuted || volume === 0;
    }
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted || volume === 0;
    }
  }, [volume, isMuted]);

  const toggleAudioPlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setMediaError(null);
    if (!audio.paused) {
      audio.pause();
      setIsPlayingMedia(false);
    } else {
      onStartPlayback(post.id);
      audio.volume = volume;
      audio.muted = isMuted || volume === 0;
      audio.play().catch((err) => {
        setIsPlayingMedia(false);
        if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
          return;
        }
        setMediaError('No fue posible reproducir este audio.');
      });
      setIsPlayingMedia(true);
    }
  };

  const skipAudioBy = (deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : mediaDurationSec;
    const next = dur > 0 ? Math.max(0, Math.min(dur, audio.currentTime + deltaSec)) : Math.max(0, audio.currentTime + deltaSec);
    audio.currentTime = next;
    setMediaCurrentSec(next);
  };

  const handleCardVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    setPreferredMediaVolume(clamped);
    if (clamped > 0 && isMuted) {
      setIsMuted(false);
      setPreferredMediaMuted(false);
    } else if (clamped === 0) {
      setIsMuted(true);
      setPreferredMediaMuted(true);
    }
  };

  const handleCardToggleMute = () => {
    const nextMuted = !(isMuted || volume === 0);
    setIsMuted(nextMuted);
    setPreferredMediaMuted(nextMuted);
    if (!nextMuted && volume === 0) {
      setVolume(0.8);
      setPreferredMediaVolume(0.8);
    }
  };

  const handleToggleLike = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      const res = await apiFetch<{ likedByMe: boolean; likesCount: number }>(
        `/api/feed/${encodeURIComponent(post.id)}/like`,
        { method: 'POST' }
      );
      onPostUpdated({
        ...post,
        likedByMe: res.likedByMe,
        likesCount: res.likesCount,
      });
    } finally {
      setLikeBusy(false);
    }
  };

  const handleForceLike = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      const res = await apiFetch<{ likedByMe: boolean; likesCount: number }>(
        `/api/feed/${encodeURIComponent(post.id)}/like`,
        { method: 'POST', body: JSON.stringify({ forceLike: true }) }
      );
      onPostUpdated({
        ...post,
        likedByMe: res.likedByMe,
        likesCount: res.likesCount,
      });
    } catch {
      // quiet
    }
  };

  const handleVideoTouchOrClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button') || targetEl.closest('input') || targetEl.closest('a')) {
      return;
    }

    const now = Date.now();
    const timeSinceLastTap = now - lastTapTimeRef.current;
    const rect = e.currentTarget.getBoundingClientRect();

    if (timeSinceLastTap < 300 || e.detail === 2 || e.detail === 3) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = now;

      // Pure musical notes burst (♪, ♫, ♬, 🎵)
      const burst = createBurstEvent(e.clientX, e.clientY, rect);
      setBursts((prev) => [...prev.slice(-8), burst]);

      handleForceLike();
      return;
    }

    lastTapTimeRef.current = now;
  };

  const handleVideoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button') || targetEl.closest('input') || targetEl.closest('a')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const isLateral = x < rect.width * 0.28 || x > rect.width * 0.72;
    if (!isLateral) return;

    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      isHolding2XRef.current = true;
      if (videoRef.current) {
        videoRef.current.playbackRate = 2.0;
        setIsSpeed2X(true);
      }
    }, 320);
  };

  const handleVideoPointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHolding2XRef.current) {
      window.setTimeout(() => {
        isHolding2XRef.current = false;
      }, 60);
      if (videoRef.current) {
        videoRef.current.playbackRate = 1.0;
        setIsSpeed2X(false);
      }
    }
  };

  const handleToggleSave = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (saveBusy) return;
    setSaveBusy(true);
    try {
      const res = await apiFetch<{ savedByMe: boolean }>(
        `/api/feed/${encodeURIComponent(post.id)}/save`,
        { method: 'POST' }
      );
      onPostUpdated({
        ...post,
        savedByMe: res.savedByMe,
      });
      if (onToast) {
        onToast(
          res.savedByMe
            ? 'Publicación guardada en tu colección privada.'
            : 'Publicación quitada de Guardados.'
        );
      }
    } finally {
      setSaveBusy(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?post=${encodeURIComponent(
      post.id
    )}`;
    const shareTitle = post.title || `${post.authorAlias} en Sound Lab Beats`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: post.description || shareTitle,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard if user cancels or platform rejects share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      if (onToast) onToast(t.feed.linkCopied);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      if (onToast) onToast(shareUrl);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    const content = commentText.trim();
    if (!content || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const res = await apiFetch<{ comments: FeedComment[]; commentsCount: number }>(
        `/api/feed/${encodeURIComponent(post.id)}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({
            content,
            parentCommentId: replyTo?.id,
          }),
        }
      );
      setCommentText('');
      setReplyTo(null);
      onPostUpdated({
        ...post,
        comments: res.comments,
        commentsCount: res.commentsCount,
      });
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await apiFetch<{ comments: FeedComment[]; commentsCount: number }>(
        `/api/feed/${encodeURIComponent(post.id)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      onPostUpdated({
        ...post,
        comments: res.comments,
        commentsCount: res.commentsCount,
      });
    } catch (err) {
      if (onToast) {
        onToast(err instanceof Error ? err.message : 'No se pudo eliminar el comentario.');
      }
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editSaving) return;
    setEditSaving(true);
    try {
      const res = await apiFetch<{ post: FeedPostView }>(
        `/api/feed/${encodeURIComponent(post.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: editTitle,
            description: editDesc,
          }),
        }
      );
      onPostUpdated(res.post);
      setIsEditing(false);
      if (onToast) onToast('Publicación actualizada.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeletePost = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/feed/${encodeURIComponent(post.id)}`, {
        method: 'DELETE',
      });
      onPostDeleted(post.id);
      if (onToast) onToast('Publicación eliminada.');
    } finally {
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!reportTarget || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      const endpoint =
        reportTarget.type === 'comment' && reportTarget.commentId
          ? `/api/feed/${encodeURIComponent(post.id)}/comments/${encodeURIComponent(
              reportTarget.commentId
            )}/report`
          : `/api/feed/${encodeURIComponent(post.id)}/report`;
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          reason: reportReason,
          details: reportDetails.trim() || undefined,
        }),
      });
      setReportTarget(null);
      setReportDetails('');
      if (onToast) {
        onToast('Reporte enviado al equipo de moderación de Sound Lab Beats.');
      }
    } finally {
      setReportSubmitting(false);
    }
  };

  const topComments = post.comments.filter((c) => !c.parentCommentId);
  const repliesByParent = post.comments.reduce<Record<string, FeedComment[]>>((acc, c) => {
    if (c.parentCommentId) {
      if (!acc[c.parentCommentId]) acc[c.parentCommentId] = [];
      acc[c.parentCommentId].push(c);
    }
    return acc;
  }, {});

  return (
    <article
      className={`rounded-2xl border bg-[#111118] overflow-hidden transition-colors ${
        highlight
          ? 'border-[#7C3AED] shadow-[0_0_30px_rgba(124,58,237,0.22)]'
          : 'border-white/[0.08] hover:border-white/[0.14]'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() =>
            onSelectAuthor(post.authorUserId, post.authorVendorId, post.isOwnerAccount)
          }
          className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
        >
          <div className="h-11 w-11 rounded-full overflow-hidden border border-[#7C3AED]/50 bg-[#171724] shrink-0 flex items-center justify-center">
            {post.authorAvatar ? (
              <img
                src={post.authorAvatar}
                alt={post.authorAlias}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-xs font-bold text-[#A78BFA]">
                {post.authorAlias.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="truncate font-display text-sm font-semibold text-white group-hover:text-[#A78BFA] transition-colors">
                {post.authorAlias}
              </span>
              <ArtistBadge
                isOwnerAccount={post.isOwnerAccount}
                role={post.authorRole}
                planTier={post.authorPlanTier}
                manualBadgeTier={post.authorManualBadgeTier}
                size="sm"
              />
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
              <span>{formatRelativeDate(post.createdAt, language)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#60A5FA]">
                {post.mediaType === 'video' ? (
                  <Video className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Disc3 className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{post.categoryTag}</span>
              </span>
            </div>
          </div>
        </button>

        {/* Author / Moderation Quick Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isPostAuthor && !isEditing && (
            <button
              type="button"
              onClick={() => {
                setEditTitle(post.title || '');
                setEditDesc(post.description || '');
                setIsEditing(true);
              }}
              title={t.feed.edit}
              aria-label={t.feed.edit}
              className="rounded-lg border border-white/10 bg-[#161622] p-2 text-[#CBD5E1] hover:text-white hover:border-[#7C3AED] cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          {(isPostAuthor || isOwnerOrAdmin) && !confirmDeleteOpen && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              title={t.feed.delete}
              aria-label={t.feed.delete}
              className="rounded-lg border border-white/10 bg-[#161622] p-2 text-[#CBD5E1] hover:text-rose-300 hover:border-rose-500/50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {!isPostAuthor && (
            <button
              type="button"
              onClick={() => setReportTarget({ type: 'post' })}
              title={t.feed.report}
              aria-label={t.feed.report}
              className="rounded-lg border border-white/10 bg-[#161622] p-2 text-[#94A3B8] hover:text-amber-300 hover:border-amber-500/40 cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Delete Confirmation */}
      {confirmDeleteOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-500/10 border-b border-rose-500/30 px-4 py-2.5 text-xs text-rose-200">
          <span>¿Seguro que deseas eliminar esta publicación?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="rounded-md border border-white/15 bg-[#161622] px-2.5 py-1 text-white hover:bg-white/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeletePost}
              className="rounded-md bg-rose-600 px-3 py-1 font-medium text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
            >
              {deleting ? 'Eliminando...' : t.feed.confirmDelete}
            </button>
          </div>
        </div>
      )}

      {/* Inline Edit Form */}
      {isEditing ? (
        <form onSubmit={handleSaveEdit} className="p-4 sm:p-5 space-y-3 bg-[#141420] border-b border-white/[0.06]">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder={t.feed.titlePlaceholder}
            maxLength={120}
            className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
          />
          <textarea
            rows={3}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            placeholder={t.feed.descriptionPlaceholder}
            maxLength={1000}
            className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="h-9 rounded-lg border border-white/10 px-3 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={editSaving}
              className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
            >
              {editSaving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      ) : (
        (post.title || post.description) && (
          <div className="px-4 sm:px-5 pt-4 pb-3 space-y-1.5">
            {post.title && (
              <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                {post.title}
              </h3>
            )}
            {post.description && (
              <p className="text-sm text-[#CBD5E1] whitespace-pre-wrap break-words leading-relaxed">
                {post.description}
              </p>
            )}
          </div>
        )
      )}

      {/* Media Section (Video Reel OR Integrated Audio Track Player) */}
      {post.mediaType === 'video' ? (
        post.processingStatus === 'processing' ? (
          <div className="relative bg-[#0B0B12] border-y border-white/[0.06] p-8 flex flex-col items-center justify-center text-center space-y-3 min-h-[260px]">
            {post.coverUrl && (
              <img
                src={post.coverUrl}
                alt={post.title || post.authorAlias}
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-md"
              />
            )}
            <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border border-[#7C3AED]/45 bg-[#7C3AED]/15">
              <Loader2 className="h-6 w-6 animate-spin text-[#A78BFA]" />
            </div>
            <div className="relative z-10 space-y-1 max-w-sm">
              <p className="font-display text-sm font-semibold text-white">
                Optimizando video a MP4 HD (H.264 / AAC)
              </p>
              <p className="text-xs text-[#CBD5E1]">
                {post.processingStage || 'Procesando video para reproducción rápida sin pérdida de nitidez...'}
              </p>
            </div>
            <div className="relative z-10 w-full max-w-xs space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#60A5FA] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, post.processingProgress || 10))}%` }}
                />
              </div>
              <p className="font-mono text-[11px] text-[#A78BFA] tabular-nums">
                {post.processingProgress || 0}% · Estará listo automáticamente aquí
              </p>
            </div>
          </div>
        ) : (
          <div
            onClick={handleVideoTouchOrClick}
            onPointerDown={handleVideoPointerDown}
            onPointerUp={handleVideoPointerUp}
            onPointerCancel={handleVideoPointerUp}
            onPointerLeave={handleVideoPointerUp}
            className="relative bg-black/95 flex items-center justify-center border-y border-white/[0.06] group cursor-pointer"
          >
            {/* Animated Musical Notes Burst (NO HEARTS) */}
            <MusicNotesBurst
              bursts={bursts}
              onBurstComplete={(id) => setBursts((prev) => prev.filter((b) => b.id !== id))}
            />

            {/* 2X Speed Badge Indicator */}
            {isSpeed2X && (
              <div className="absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#7C3AED] px-3 py-1 text-xs font-bold text-white shadow-lg animate-pulse">
                <span>2X · Velocidad Rápida</span>
              </div>
            )}

            {mediaError ? (
              <div className="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center">
                <p className="text-xs sm:text-sm text-rose-200">{mediaError}</p>
                <button
                  type="button"
                  onClick={() => {
                    mediaRetryCountRef.current = 0;
                    setMediaError(null);
                    window.setTimeout(() => {
                      const vid = videoRef.current;
                      if (vid) {
                        vid.load();
                        vid.play().catch(() => {});
                      }
                    }, 50);
                  }}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reintentar video</span>
                </button>
              </div>
            ) : (
              <video
                key={post.mediaUrl}
                ref={videoRef}
                src={post.mediaUrl}
                poster={post.coverUrl}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  e.currentTarget.volume = volume;
                  e.currentTarget.muted = isMuted || volume === 0;
                }}
                onVolumeChange={(e) => {
                  const vid = e.currentTarget;
                  setVolume(vid.volume);
                  setIsMuted(vid.muted || vid.volume === 0);
                  setPreferredMediaVolume(vid.volume);
                  setPreferredMediaMuted(vid.muted || vid.volume === 0);
                }}
                onPlay={() => {
                  onStartPlayback(post.id);
                  mediaRetryCountRef.current = 0;
                  setMediaError(null);
                  setIsPlayingMedia(true);
                  if (!viewRecordedRef.current) {
                    viewRecordedRef.current = true;
                    apiFetch<{ viewsCount: number }>(`/api/feed/${encodeURIComponent(post.id)}/view`, { method: 'POST' })
                      .then((res) => {
                        if (res && typeof res.viewsCount === 'number') {
                          onPostUpdated({ ...post, viewsCount: res.viewsCount });
                        }
                      })
                      .catch(() => {});
                  }
                }}
                onPause={() => setIsPlayingMedia(false)}
                onEnded={() => setIsPlayingMedia(false)}
                onError={(e) => {
                  const vid = e.currentTarget;
                  const errCode = vid.error?.code;
                  if (errCode === 1) {
                    // MEDIA_ERR_ABORTED (transient abort during src swap or navigation)
                    return;
                  }
                  if (errCode === 2 && mediaRetryCountRef.current < 1) {
                    mediaRetryCountRef.current += 1;
                    window.setTimeout(() => {
                      if (videoRef.current === vid) {
                        vid.load();
                      }
                    }, 450);
                    return;
                  }
                  setIsPlayingMedia(false);
                  const msg =
                    errCode === 2
                      ? 'Error de red al cargar el video. Verifica tu conexión e inténtalo de nuevo.'
                      : errCode === 3
                      ? 'Error al decodificar este video en el dispositivo.'
                      : errCode === 4
                      ? 'Este formato de video no es compatible con tu navegador.'
                      : 'No fue posible reproducir este video.';
                  setMediaError(msg);
                }}
                className={`w-full object-contain bg-black ${
                  compactProfileMode ? 'max-h-[360px]' : 'max-h-[540px]'
                }`}
              />
            )}
            {onOpenReelsModal && !mediaError && (
              <button
                type="button"
                onClick={() => onOpenReelsModal(post.id)}
                className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md hover:border-[#A78BFA] hover:bg-black/85 transition-colors cursor-pointer"
              >
                <Film className="h-3.5 w-3.5 text-[#A78BFA]" />
                <span>Ver en Reels</span>
                <Maximize2 className="h-3 w-3 text-white/70" />
              </button>
            )}
          </div>
        )
      ) : (
        <div className="mx-4 sm:mx-5 my-3 rounded-xl border border-white/10 bg-gradient-to-br from-[#171429] via-[#12131F] to-[#0D0D14] p-4 space-y-3">
          <audio
            key={post.mediaUrl}
            ref={audioRef}
            src={post.mediaUrl}
            preload="metadata"
            muted={isMuted || volume === 0}
            onLoadedMetadata={(e) => {
              const audio = e.currentTarget;
              audio.volume = volume;
              audio.muted = isMuted || volume === 0;
              if (Number.isFinite(audio.duration) && audio.duration > 0) {
                setMediaDurationSec(audio.duration);
              }
            }}
            onDurationChange={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setMediaDurationSec(dur);
            }}
            onTimeUpdate={(e) => {
              setMediaCurrentSec(e.currentTarget.currentTime);
            }}
            onWaiting={() => setIsBufferingMedia(true)}
            onCanPlay={() => setIsBufferingMedia(false)}
            onPlay={() => {
              onStartPlayback(post.id);
              mediaRetryCountRef.current = 0;
              setMediaError(null);
              setIsBufferingMedia(false);
              setIsPlayingMedia(true);
            }}
            onPause={() => {
              setIsBufferingMedia(false);
              setIsPlayingMedia(false);
            }}
            onEnded={() => {
              setIsBufferingMedia(false);
              setIsPlayingMedia(false);
              setMediaCurrentSec(0);
            }}
            onError={(e) => {
              const audio = e.currentTarget;
              const errCode = audio.error?.code;
              if (errCode === 1) return;
              if (errCode === 2 && mediaRetryCountRef.current < 1) {
                mediaRetryCountRef.current += 1;
                window.setTimeout(() => {
                  if (audioRef.current === audio) {
                    audio.load();
                  }
                }, 450);
                return;
              }
              setIsBufferingMedia(false);
              setIsPlayingMedia(false);
              const msg =
                errCode === 2
                  ? 'Error de red al cargar este audio.'
                  : errCode === 3
                  ? 'Error al decodificar este archivo de audio.'
                  : errCode === 4
                  ? 'Formato de audio no compatible con este navegador.'
                  : 'No fue posible cargar este archivo de audio.';
              setMediaError(msg);
            }}
          />

          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 sm:h-20 sm:w-20 rounded-xl overflow-hidden border border-white/15 bg-[#191928] shrink-0 flex items-center justify-center shadow-lg">
              {post.coverUrl ? (
                <img
                  src={post.coverUrl}
                  alt={post.title || post.authorAlias}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Disc3
                  className={`h-8 w-8 text-[#A78BFA] ${isPlayingMedia ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate font-display text-sm sm:text-base font-semibold text-white">
                {post.title || `${post.categoryTag} · ${post.authorAlias}`}
              </p>
              <p className="truncate text-xs text-[#94A3B8]">
                {post.authorAlias} · {post.categoryTag}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={toggleAudioPlay}
                  aria-label={isPlayingMedia ? 'Pausar audio' : 'Reproducir audio'}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C3AED] px-3.5 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  {isBufferingMedia ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Cargando...</span>
                    </>
                  ) : isPlayingMedia ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Escuchar</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => skipAudioBy(-10)}
                  aria-label="Retroceder 10 segundos"
                  title="-10s"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#191926] text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => skipAudioBy(10)}
                  aria-label="Adelantar 10 segundos"
                  title="+10s"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#191926] text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>

                <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#191926] px-2 h-9">
                  <button
                    type="button"
                    onClick={handleCardToggleMute}
                    aria-label={isMuted || volume === 0 ? 'Activar sonido' : 'Silenciar'}
                    className="inline-flex items-center justify-center text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="h-4 w-4 text-amber-300" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleCardVolumeChange(parseFloat(e.target.value))}
                    aria-label="Volumen de audio"
                    className="w-16 sm:w-20 accent-[#7C3AED] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {mediaError && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <span>{mediaError}</span>
              <button
                type="button"
                onClick={() => {
                  setMediaError(null);
                  const audio = audioRef.current;
                  if (audio) {
                    audio.load();
                    audio.play().catch(() => {});
                  }
                }}
                className="underline font-medium hover:text-white cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Interactive Audio Scrubber */}
          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={mediaDurationSec || 100}
              step={0.25}
              value={mediaCurrentSec}
              aria-label="Progreso de reproducción"
              onChange={(e) => {
                const next = Number(e.target.value);
                setMediaCurrentSec(next);
                if (audioRef.current) {
                  audioRef.current.currentTime = next;
                }
              }}
              className="w-full h-1.5 accent-[#7C3AED] cursor-pointer"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#94A3B8] tabular-nums">
              <span>{formatDuration(mediaCurrentSec)}</span>
              <span>{formatDuration(mediaDurationSec)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Interaction Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-white/[0.06] bg-[#0F0F16]">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            disabled={likeBusy}
            onClick={handleToggleLike}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
              post.likedByMe
                ? 'border-[#7C3AED]/50 bg-[#7C3AED]/15 text-[#A78BFA]'
                : 'border-white/10 bg-[#161622] text-[#CBD5E1] hover:border-[#7C3AED]/40 hover:text-white'
            }`}
          >
            <Music
              className={`h-4 w-4 ${post.likedByMe ? 'text-[#A78BFA] fill-[#A78BFA]' : ''}`}
              aria-hidden="true"
            />
            <span className="font-mono tabular-nums">{post.likesCount}</span>
            <span className="hidden sm:inline">Me gusta</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((prev) => !prev)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
              commentsOpen
                ? 'border-[#7C3AED]/60 bg-[#7C3AED]/15 text-[#DDD6FE]'
                : 'border-white/10 bg-[#161622] text-[#CBD5E1] hover:border-[#7C3AED]/50 hover:text-white'
            }`}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono tabular-nums">{post.commentsCount}</span>
            <span className="hidden sm:inline">{t.feed.comments}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#161622] px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#60A5FA]/50 hover:text-white transition-colors cursor-pointer"
          >
            {shareCopied ? (
              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            ) : (
              <Share2 className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {shareCopied ? 'Copiado' : t.feed.share}
            </span>
          </button>
        </div>

        <button
          type="button"
          disabled={saveBusy}
          onClick={handleToggleSave}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
            post.savedByMe
              ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FDE68A]'
              : 'border-white/10 bg-[#161622] text-[#CBD5E1] hover:border-[#F59E0B]/40 hover:text-white'
          }`}
        >
          <Bookmark
            className={`h-4 w-4 ${post.savedByMe ? 'fill-[#F59E0B] text-[#F59E0B]' : ''}`}
            aria-hidden="true"
          />
          <span>{post.savedByMe ? t.feed.saved : t.feed.save}</span>
        </button>
      </div>

      {/* Report Inline Panel */}
      {reportTarget && (
        <form
          onSubmit={handleSubmitReport}
          className="border-t border-amber-500/30 bg-[#181410] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-200">
              {reportTarget.type === 'comment'
                ? 'Denunciar comentario'
                : 'Denunciar publicación'}
            </span>
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="Contenido inapropiado o spam">Contenido inapropiado o spam</option>
              <option value="Acoso o lenguaje ofensivo">Acoso o lenguaje ofensivo</option>
              <option value="Infracción de derechos de autor">Infracción de derechos de autor</option>
              <option value="Audio o archivo fraudulento">Audio o archivo fraudulento</option>
            </select>
            <input
              type="text"
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Detalle adicional (opcional)"
              maxLength={300}
              className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="h-8 rounded-md border border-white/10 px-3 text-xs text-[#CBD5E1] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={reportSubmitting}
              className="h-8 rounded-md bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
            >
              {reportSubmitting ? 'Enviando...' : 'Enviar denuncia'}
            </button>
          </div>
        </form>
      )}

      {/* Expandable Comments Section */}
      {commentsOpen && (
        <div className="border-t border-white/[0.06] bg-[#0B0B11] p-4 sm:p-5 space-y-4">
          {topComments.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              Aún no hay comentarios. ¡Comparte tu opinión con {post.authorAlias}!
            </p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {topComments.map((cmt) => {
                const replies = repliesByParent[cmt.id] || [];
                const canDeleteCmt =
                  Boolean(currentUser) &&
                  (currentUser!.id === cmt.authorUserId || isPostAuthor || isOwnerOrAdmin);

                return (
                  <div key={cmt.id} className="space-y-2">
                    <div className="rounded-xl border border-white/[0.06] bg-[#13131D] p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectAuthor(cmt.authorUserId, undefined, cmt.isOwnerAccount)
                          }
                          className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:opacity-85"
                        >
                          <div className="h-7 w-7 rounded-full overflow-hidden border border-white/10 bg-[#1B1B29] shrink-0 flex items-center justify-center">
                            {cmt.authorAvatar ? (
                              <img
                                src={cmt.authorAvatar}
                                alt={cmt.authorAlias}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] font-bold text-[#A78BFA]">
                                {cmt.authorAlias.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <span className="truncate text-xs font-semibold text-white">
                            {cmt.authorAlias}
                          </span>
                          <ArtistBadge
                            isOwnerAccount={cmt.isOwnerAccount}
                            role={cmt.authorRole}
                            planTier={cmt.authorPlanTier}
                            manualBadgeTier={cmt.authorManualBadgeTier}
                            size="xs"
                          />
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-[#64748B]">
                          <span>{formatRelativeDate(cmt.createdAt, language)}</span>
                          {currentUser && (
                            <button
                              type="button"
                              onClick={() => setReplyTo(cmt)}
                              className="text-[#A78BFA] hover:underline px-1 cursor-pointer"
                            >
                              {t.feed.reply}
                            </button>
                          )}
                          {canDeleteCmt && (
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(cmt.id)}
                              title="Eliminar comentario"
                              className="text-[#94A3B8] hover:text-rose-400 p-0.5 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                          {currentUser && currentUser.id !== cmt.authorUserId && (
                            <button
                              type="button"
                              onClick={() =>
                                setReportTarget({ type: 'comment', commentId: cmt.id })
                              }
                              title="Denunciar comentario"
                              className="text-[#94A3B8] hover:text-amber-300 p-0.5 cursor-pointer"
                            >
                              <Flag className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[#E2E8F0] whitespace-pre-wrap break-words pl-9">
                        {cmt.content}
                      </p>
                    </div>

                    {/* Replies */}
                    {replies.length > 0 && (
                      <div className="ml-6 sm:ml-9 space-y-2 border-l border-white/10 pl-3">
                        {replies.map((rep) => {
                          const canDeleteRep =
                            Boolean(currentUser) &&
                            (currentUser!.id === rep.authorUserId ||
                              isPostAuthor ||
                              isOwnerOrAdmin);
                          return (
                            <div
                              key={rep.id}
                              className="rounded-xl border border-white/[0.05] bg-[#101018] p-2.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectAuthor(
                                      rep.authorUserId,
                                      undefined,
                                      rep.isOwnerAccount
                                    )
                                  }
                                  className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:opacity-85"
                                >
                                  <CornerDownRight className="h-3 w-3 text-[#7C3AED] shrink-0" />
                                  <span className="truncate text-xs font-semibold text-white">
                                    {rep.authorAlias}
                                  </span>
                                  <ArtistBadge
                                    isOwnerAccount={rep.isOwnerAccount}
                                    role={rep.authorRole}
                                    planTier={rep.authorPlanTier}
                                    manualBadgeTier={rep.authorManualBadgeTier}
                                    size="xs"
                                  />
                                </button>
                                <div className="flex items-center gap-1.5 text-[10px] text-[#64748B]">
                                  <span>{formatRelativeDate(rep.createdAt, language)}</span>
                                  {canDeleteRep && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteComment(rep.id)}
                                      className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs text-[#CBD5E1] whitespace-pre-wrap break-words pl-4">
                                {rep.content}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* New Comment Input */}
          <form onSubmit={handleAddComment} className="space-y-2">
            {replyTo && (
              <div className="flex items-center justify-between rounded-lg bg-[#7C3AED]/15 border border-[#7C3AED]/30 px-3 py-1.5 text-[11px] text-[#DDD6FE]">
                <span>
                  Respondiendo a <strong>{replyTo.authorAlias}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={500}
                placeholder={
                  currentUser
                    ? t.feed.writeComment
                    : 'Inicia sesión para comentar en esta publicación...'
                }
                onFocus={() => {
                  if (!currentUser) onOpenAuth();
                }}
                className="flex-1 h-10 rounded-xl border border-white/10 bg-[#14141F] px-3.5 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || commentSubmitting}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.feed.sendComment}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
};
