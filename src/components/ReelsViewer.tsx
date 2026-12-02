import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Edit3,
  Film,
  Flag,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreVertical,
  Music,
  Pause,
  Play,
  RotateCcw,
  Send,
  Share2,
  Trash2,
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

interface ReelsViewerProps {
  posts: FeedPostView[];
  initialPostId?: string | null;
  currentUser: UserAccount | null;
  language: LanguageCode;
  isFullscreen?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onToggleFullscreen?: (next: boolean) => void;
  onCloseFullscreen?: () => void;
  onStartPlayback: (postId: string) => void;
  activeMediaPostId: string | null;
  onOpenAuth: () => void;
  onSelectAuthor: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onPostUpdated: (updated: FeedPostView) => void;
  onPostDeleted: (postId: string) => void;
  onToast?: (msg: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatRelativeDate(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return language === 'en' ? 'Just now' : language === 'pt' ? 'Agora' : 'Ahora';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return language === 'en' ? `${mins}m` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return language === 'en' ? `${hrs}h` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return language === 'en' ? `${days}d` : `${days}d`;
  return date.toLocaleDateString();
}

interface ReelSlideProps {
  post: FeedPostView;
  index: number;
  activeIndex: number;
  isMuted: boolean;
  volume: number;
  autoMutedPrompt: boolean;
  isExternallyPaused: boolean;
  currentUser: UserAccount | null;
  language: LanguageCode;
  onToggleMute: () => void;
  onVolumeChange: (vol: number) => void;
  onEnsurePlayOwnership: (postId: string) => void;
  onForceMutedAutoplay: () => void;
  onOpenAuth: () => void;
  onOpenComments: (post: FeedPostView) => void;
  onSelectAuthor: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onPostUpdated: (updated: FeedPostView) => void;
  onPostDeleted: (postId: string) => void;
  onToast?: (msg: string) => void;
}

const ReelSlide: React.FC<ReelSlideProps> = ({
  post,
  index,
  activeIndex,
  isMuted,
  volume,
  autoMutedPrompt,
  isExternallyPaused,
  currentUser,
  language,
  onToggleMute,
  onVolumeChange,
  onEnsurePlayOwnership,
  onForceMutedAutoplay,
  onOpenAuth,
  onOpenComments,
  onSelectAuthor,
  onPostUpdated,
  onPostDeleted,
  onToast,
}) => {
  const t = getTranslations(language);
  const videoRef = useRef<HTMLVideoElement>(null);

  const isActive = index === activeIndex;
  const shouldRenderVideo = Math.abs(index - activeIndex) <= 1;
  const preloadMode: 'auto' | 'metadata' | 'none' =
    index === activeIndex || index === activeIndex + 1
      ? 'auto'
      : index === activeIndex - 1
      ? 'metadata'
      : 'none';

  const [userPaused, setUserPaused] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(post.durationSec || 0);
  const [tapFeedback, setTapFeedback] = useState<'play' | 'pause' | null>(null);
  const [descExpanded, setDescExpanded] = useState(false);

  // Musical notes burst animation on double/triple tap (NO HEARTS)
  const [bursts, setBursts] = useState<BurstEvent[]>([]);
  const lastTapTimeRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const isHolding2XRef = useRef<boolean>(false);
  const viewRecordedRef = useRef<boolean>(false);

  // 2X Speed on lateral hold state
  const [isSpeed2X, setIsSpeed2X] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const isHoldingLeftOrRightRef = useRef(false);
  const videoRetryCountRef = useRef(0);

  const [likeBusy, setLikeBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Edit / Delete / Report inside Reel menu
  const [editingOpen, setEditingOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title || '');
  const [editDesc, setEditDesc] = useState(post.description || '');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Contenido inapropiado o spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const tapTimerRef = useRef<number | null>(null);

  const isPostAuthor = Boolean(currentUser && currentUser.id === post.authorUserId);
  const isOwnerOrAdmin = Boolean(
    currentUser && (currentUser.role === 'OWNER' || currentUser.role === 'admin')
  );
  const isProcessing = post.processingStatus === 'processing';

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  useEffect(() => {
    videoRetryCountRef.current = 0;
    setMediaError(null);
  }, [post.mediaUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.setAttribute('webkit-playsinline', 'true');
      vid.setAttribute('x5-playsinline', 'true');
    }
  }, [post.mediaUrl, shouldRenderVideo, mediaError]);

  // Auto-play active Reel and immediately pause inactive ones
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (!isActive || isProcessing || isExternallyPaused) {
      if (!vid.paused) vid.pause();
      setIsPlaying(false);
      if (!isActive) {
        setUserPaused(false);
        setMenuOpen(false);
      }
      return;
    }

    if (userPaused) return;

    onEnsurePlayOwnership(post.id);
    vid.volume = volume;
    vid.muted = isMuted || volume === 0;
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
          return;
        }
        // Browser blocked unmuted autoplay -> smoothly retry muted so video never stalls
        if (!vid.muted) {
          vid.muted = true;
          onForceMutedAutoplay();
          vid.play().catch(() => setIsPlaying(false));
        } else {
          setIsPlaying(false);
        }
      });
    }
  }, [
    isActive,
    isProcessing,
    isExternallyPaused,
    userPaused,
    isMuted,
    volume,
    post.id,
    post.mediaUrl,
    onEnsurePlayOwnership,
    onForceMutedAutoplay,
  ]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted || volume === 0;
    }
  }, [isMuted, volume]);

  const showTapOverlay = (state: 'play' | 'pause') => {
    setTapFeedback(state);
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => setTapFeedback(null), 520);
  };

  const handleTogglePlayTap = () => {
    const vid = videoRef.current;
    if (!vid || isProcessing) return;
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (vid.paused) {
      setUserPaused(false);
      onEnsurePlayOwnership(post.id);
      vid.play().catch(() => setIsPlaying(false));
      showTapOverlay('play');
    } else {
      setUserPaused(true);
      vid.pause();
      showTapOverlay('pause');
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

    if (timeSinceLastTap < 300) {
      // DOUBLE TAP OR MULTI TAP:
      // IMMEDIATELY CANCEL SINGLE-TAP PAUSE TIMER SO VIDEO NEVER PAUSES!
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = now;

      // Spawn purely musical notes animation (♪, ♫, ♬, 🎵)
      const burst = createBurstEvent(e.clientX, e.clientY, rect);
      setBursts((prev) => [...prev.slice(-8), burst]);

      // Add like or show animation if already liked
      handleForceLike();
      return;
    }

    // FIRST TAP: Delay play/pause by 240ms in case second tap arrives
    lastTapTimeRef.current = now;
    if (singleTapTimerRef.current) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      if (!isHolding2XRef.current) {
        handleTogglePlayTap();
      }
    }, 240);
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
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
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
      onPostUpdated({ ...post, savedByMe: res.savedByMe });
      if (onToast) {
        onToast(
          res.savedByMe
            ? 'Reel guardado en tu colección privada.'
            : 'Reel quitado de Guardados.'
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
    const shareTitle = post.title || `${post.authorAlias} · Sound Lab Beats`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: post.description || shareTitle,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      if (onToast) onToast(t.feed.linkCopied);
      window.setTimeout(() => setShareCopied(false), 2400);
    } catch {
      if (onToast) onToast(shareUrl);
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
          body: JSON.stringify({ title: editTitle, description: editDesc }),
        }
      );
      onPostUpdated(res.post);
      setEditingOpen(false);
      if (onToast) onToast('Reel actualizado.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeletePost = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/feed/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
      onPostDeleted(post.id);
      if (onToast) onToast('Reel eliminado.');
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
    if (reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await apiFetch(`/api/feed/${encodeURIComponent(post.id)}/report`, {
        method: 'POST',
        body: JSON.stringify({
          reason: reportReason,
          details: reportDetails.trim() || undefined,
        }),
      });
      setReportOpen(false);
      setReportDetails('');
      if (onToast) onToast('Reporte enviado al equipo de moderación.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const progressPct =
    durationSec > 0 ? Math.min(100, Math.max(0, (currentSec / durationSec) * 100)) : 0;

  return (
    <div
      data-reel-index={index}
      className="relative h-full w-full shrink-0 snap-start snap-always flex items-center justify-center bg-[#060609] select-none"
    >
      {/* Theater Vertical Frame (9:16 on desktop/tablet, full viewport on mobile) */}
      <div className="relative h-full w-full sm:w-auto sm:aspect-[9/16] sm:max-h-full sm:max-w-[500px] overflow-hidden sm:rounded-2xl sm:border sm:border-white/10 bg-black shadow-2xl">
        {/* Ambient blurred poster backdrop so horizontal or square videos frame gracefully with zero distortion */}
        {post.coverUrl && (
          <img
            src={post.coverUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 blur-2xl scale-110"
          />
        )}

        {/* Video Playback Surface or Processing State */}
        {isProcessing ? (
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-4 bg-black/75 p-6 text-center backdrop-blur-sm">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#7C3AED]/50 bg-[#7C3AED]/20">
              <Loader2 className="h-7 w-7 animate-spin text-[#A78BFA]" />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <p className="font-display text-base font-semibold text-white">
                Optimizando Reel a MP4 HD
              </p>
              <p className="text-xs text-[#CBD5E1]">
                {post.processingStage || 'Convirtiendo a H.264 / AAC conservando la mayor calidad...'}
              </p>
            </div>
            <div className="w-full max-w-[240px] space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#60A5FA] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, post.processingProgress || 10))}%` }}
                />
              </div>
              <p className="font-mono text-xs text-[#A78BFA] tabular-nums">
                {post.processingProgress || 0}% · Listo automáticamente al terminar
              </p>
            </div>
          </div>
        ) : mediaError ? (
          <div className="relative z-20 flex h-full w-full flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center">
            <p className="text-sm font-medium text-white">{mediaError}</p>
            <button
              type="button"
              onClick={() => {
                videoRetryCountRef.current = 0;
                setMediaError(null);
                window.setTimeout(() => {
                  const vid = videoRef.current;
                  if (vid) {
                    vid.load();
                    vid.play().catch(() => setIsPlaying(false));
                  }
                }, 50);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reintentar video</span>
            </button>
          </div>
        ) : shouldRenderVideo ? (
          <div
            onClick={handleVideoTouchOrClick}
            onPointerDown={handleVideoPointerDown}
            onPointerUp={handleVideoPointerUp}
            onPointerCancel={handleVideoPointerUp}
            onPointerLeave={handleVideoPointerUp}
            className="relative h-full w-full cursor-pointer select-none"
          >
            {/* Animated Musical Notes Burst (NO HEARTS) */}
            <MusicNotesBurst
              bursts={bursts}
              onBurstComplete={(id) => setBursts((prev) => prev.filter((b) => b.id !== id))}
            />

            {/* 2X Speed Badge Indicator */}
            {isSpeed2X && (
              <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#7C3AED] px-3.5 py-1 text-xs font-bold text-white shadow-lg animate-pulse">
                <span>2X · Velocidad Rápida</span>
              </div>
            )}

            <video
              key={post.mediaUrl}
              ref={videoRef}
              src={post.mediaUrl}
              poster={post.coverUrl}
              loop
              playsInline
              muted={isMuted || volume === 0}
              preload={preloadMode}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
                e.currentTarget.volume = volume;
                e.currentTarget.muted = isMuted || volume === 0;
              }}
              onTimeUpdate={(e) => {
                setCurrentSec(e.currentTarget.currentTime);
              }}
              onWaiting={() => setIsBuffering(true)}
              onStalled={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => {
                videoRetryCountRef.current = 0;
                setIsBuffering(false);
                setMediaError(null);
                setIsPlaying(true);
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
              onPause={() => {
                setIsBuffering(false);
                setIsPlaying(false);
              }}
              onError={(e) => {
                const vid = e.currentTarget;
                const errCode = vid.error?.code;
                if (errCode === 1) {
                  // MEDIA_ERR_ABORTED during fast swipe / unmount
                  return;
                }
                if (errCode === 2 && videoRetryCountRef.current < 1) {
                  videoRetryCountRef.current += 1;
                  window.setTimeout(() => {
                    if (videoRef.current === vid) {
                      vid.load();
                      if (isActive && !userPaused) {
                        vid.play().catch(() => {});
                      }
                    }
                  }, 450);
                  return;
                }
                setIsBuffering(false);
                setIsPlaying(false);
                const msg =
                  errCode === 2
                    ? 'Error de red al cargar este video. Verifica tu conexión.'
                    : errCode === 3
                    ? 'Error al decodificar este video en tu dispositivo.'
                    : errCode === 4
                    ? 'Formato de video no compatible con este navegador.'
                    : 'No fue posible reproducir este video en tu navegador.';
                setMediaError(msg);
              }}
              className="h-full w-full object-contain bg-transparent pointer-events-none"
            />
          </div>
        ) : (
          <div className="relative z-10 flex h-full w-full items-center justify-center bg-black">
            {post.coverUrl ? (
              <img
                src={post.coverUrl}
                alt={post.title || post.authorAlias}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            ) : (
              <Film className="h-10 w-10 text-white/25" aria-hidden="true" />
            )}
          </div>
        )}

        {/* Buffering indicator */}
        {!isProcessing && !mediaError && isBuffering && isActive && isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="rounded-full bg-black/55 p-3 backdrop-blur-sm">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </div>
          </div>
        )}

        {/* Center Paused State / Tap Feedback */}
        {!isProcessing && !mediaError && ((isActive && !isPlaying && userPaused) || tapFeedback) && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-transform duration-150">
              {tapFeedback === 'play' ? (
                <Play className="h-8 w-8 fill-white ml-0.5" />
              ) : tapFeedback === 'pause' || userPaused ? (
                <Pause className="h-8 w-8 fill-white" />
              ) : (
                <Play className="h-8 w-8 fill-white ml-0.5" />
              )}
            </div>
          </div>
        )}

        {/* Top-Right Sound Toggle + Volume Slider (44x44px hit target) */}
        {!isProcessing && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-3.5 right-3.5 z-30 flex items-center gap-2 rounded-full bg-black/60 pr-2.5 backdrop-blur-md border border-white/15"
          >
            <button
              type="button"
              onClick={() => {
                onToggleMute();
                const vid = videoRef.current;
                if (vid) {
                  const nextMuted = !(isMuted || volume === 0);
                  vid.muted = nextMuted;
                  if (!nextMuted && vid.paused && isActive) {
                    vid.play().catch(() => {});
                  }
                }
              }}
              aria-label={isMuted || volume === 0 ? 'Activar sonido' : 'Silenciar'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <>
                  <VolumeX className="h-4 w-4 text-amber-300 shrink-0" />
                  <span className={autoMutedPrompt ? 'inline text-amber-200 font-semibold' : 'hidden sm:inline'}>
                    {autoMutedPrompt ? 'Activar sonido' : 'Sonido off'}
                  </span>
                </>
              ) : (
                <Volume2 className="h-4 w-4 text-white shrink-0" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              aria-label="Volumen del Reel"
              className="w-16 sm:w-20 accent-[#A78BFA] cursor-pointer"
            />
          </div>
        )}

        {/* Right-Side Vertical Interaction Rail (Instagram Reels / TikTok Style) */}
        <div className="absolute right-2.5 bottom-16 sm:bottom-14 z-30 flex flex-col items-center gap-3">
          {/* Creator Avatar */}
          <button
            type="button"
            onClick={() =>
              onSelectAuthor(post.authorUserId, post.authorVendorId, post.isOwnerAccount)
            }
            aria-label={`Ver perfil de ${post.authorAlias}`}
            className="relative flex min-h-[44px] min-w-[44px] items-center justify-center cursor-pointer group"
          >
            <div className="h-11 w-11 rounded-full overflow-hidden border-2 border-white shadow-lg bg-[#171724] flex items-center justify-center group-hover:border-[#A78BFA] transition-colors">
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
          </button>

          {/* Me gusta (Nota musical) */}
          <button
            type="button"
            disabled={likeBusy}
            onClick={handleToggleLike}
            aria-label="Me gusta"
            className="flex flex-col items-center gap-0.5 min-h-[44px] min-w-[44px] justify-center cursor-pointer group"
          >
            <span
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md border transition-transform duration-150 group-active:scale-90 ${
                post.likedByMe
                  ? 'bg-[#7C3AED]/30 border-[#A78BFA]/70 text-[#A78BFA]'
                  : 'bg-black/50 border-white/15 text-white group-hover:bg-black/70'
              }`}
            >
              <Music className={`h-5 w-5 ${post.likedByMe ? 'text-[#A78BFA] fill-[#A78BFA]' : ''}`} />
            </span>
            <span className="font-mono text-[11px] font-semibold text-white drop-shadow tabular-nums">
              {post.likesCount}
            </span>
          </button>

          {/* Comentarios */}
          <button
            type="button"
            onClick={() => onOpenComments(post)}
            aria-label={t.feed.comments}
            className="flex flex-col items-center gap-0.5 min-h-[44px] min-w-[44px] justify-center cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 border border-white/15 text-white backdrop-blur-md group-hover:bg-black/70 transition-transform duration-150 group-active:scale-90">
              <MessageCircle className="h-5 w-5" />
            </span>
            <span className="font-mono text-[11px] font-semibold text-white drop-shadow tabular-nums">
              {post.commentsCount}
            </span>
          </button>

          {/* Guardar en favoritos */}
          <button
            type="button"
            disabled={saveBusy}
            onClick={handleToggleSave}
            aria-label={post.savedByMe ? t.feed.saved : t.feed.save}
            className="flex flex-col items-center gap-0.5 min-h-[44px] min-w-[44px] justify-center cursor-pointer group"
          >
            <span
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md border transition-transform duration-150 group-active:scale-90 ${
                post.savedByMe
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-300'
                  : 'bg-black/50 border-white/15 text-white group-hover:bg-black/70'
              }`}
            >
              <Bookmark
                className={`h-5 w-5 ${post.savedByMe ? 'fill-amber-400 text-amber-400' : ''}`}
              />
            </span>
            <span className="text-[10px] font-medium text-white drop-shadow">
              {post.savedByMe ? t.feed.saved : t.feed.save}
            </span>
          </button>

          {/* Compartir */}
          <button
            type="button"
            onClick={handleShare}
            aria-label={t.feed.share}
            className="flex flex-col items-center gap-0.5 min-h-[44px] min-w-[44px] justify-center cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 border border-white/15 text-white backdrop-blur-md group-hover:bg-black/70 transition-transform duration-150 group-active:scale-90">
              {shareCopied ? (
                <Check className="h-5 w-5 text-emerald-400" />
              ) : (
                <Share2 className="h-5 w-5" />
              )}
            </span>
            <span className="text-[10px] font-medium text-white drop-shadow">
              {shareCopied ? 'Copiado' : t.feed.share}
            </span>
          </button>

          {/* Más opciones (Editar / Eliminar / Denunciar) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Más opciones"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 border border-white/15 text-white backdrop-blur-md hover:bg-black/70 cursor-pointer"
            >
              <MoreVertical className="h-5 w-5" />
            </button>

            {menuOpen && (
              <div className="absolute right-12 bottom-0 w-44 rounded-xl border border-white/15 bg-[#12121B]/95 p-1.5 shadow-2xl backdrop-blur-md text-xs z-40">
                {isPostAuthor && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setEditTitle(post.title || '');
                      setEditDesc(post.description || '');
                      setEditingOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-[#A78BFA]" />
                    <span>{t.feed.edit}</span>
                  </button>
                )}
                {(isPostAuthor || isOwnerOrAdmin) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDeleteOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.feed.delete}</span>
                  </button>
                )}
                {!isPostAuthor && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t.feed.report}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Metadata Scrim (WCAG contrast scrim, clean unboxed metadata) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent pt-16 pb-6 pl-4 pr-20">
          <div className="pointer-events-auto space-y-1.5 max-w-[340px]">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  onSelectAuthor(post.authorUserId, post.authorVendorId, post.isOwnerAccount)
                }
                className="font-display text-sm font-semibold text-white hover:text-[#A78BFA] transition-colors cursor-pointer"
              >
                @{post.authorAlias}
              </button>
              <ArtistBadge
                isOwnerAccount={post.isOwnerAccount}
                role={post.authorRole}
                planTier={post.authorPlanTier}
                manualBadgeTier={post.authorManualBadgeTier}
                size="sm"
              />
            </div>

            <div className="flex items-center gap-2 text-[11px] text-white/75">
              <span>{post.categoryTag}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeDate(post.createdAt, language)}</span>
              {durationSec > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatTime(currentSec)} / {formatTime(durationSec)}
                  </span>
                </>
              )}
            </div>

            {post.title && (
              <p className="font-display text-sm font-semibold text-white leading-snug">
                {post.title}
              </p>
            )}

            {post.description && (
              <div>
                <p
                  className={`text-xs text-white/90 leading-relaxed ${
                    descExpanded ? 'max-h-28 overflow-y-auto' : 'line-clamp-2'
                  }`}
                >
                  {post.description}
                </p>
                {post.description.length > 90 && (
                  <button
                    type="button"
                    onClick={() => setDescExpanded((v) => !v)}
                    className="mt-0.5 text-[11px] font-medium text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {descExpanded ? 'Ver menos' : 'Ver más'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Edge Interactive Video Progress Scrubber */}
        {!isProcessing && (
          <div className="absolute inset-x-0 bottom-0 z-30 px-2 pb-1.5 group">
            <div className="relative h-2.5 flex items-center">
              <div className="h-1 group-hover:h-1.5 w-full rounded-full bg-white/25 overflow-hidden transition-all">
                <div
                  className="h-full bg-[#A78BFA]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={durationSec || 100}
                step={0.1}
                value={currentSec}
                aria-label="Posición del video"
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setCurrentSec(next);
                  if (videoRef.current) videoRef.current.currentTime = next;
                }}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              />
            </div>
          </div>
        )}

        {/* Inline Overlays for Edit / Confirm Delete / Report */}
        {editingOpen && (
          <div className="absolute inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#12121A] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-white">Editar Reel</h3>
                <button
                  type="button"
                  onClick={() => setEditingOpen(false)}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder={t.feed.titlePlaceholder}
                maxLength={120}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
              />
              <textarea
                rows={3}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder={t.feed.descriptionPlaceholder}
                maxLength={1000}
                className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingOpen(false)}
                  className="h-9 rounded-lg border border-white/10 px-3 text-xs text-[#CBD5E1] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  {editSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        )}

        {confirmDeleteOpen && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-xs rounded-2xl border border-rose-500/40 bg-[#141118] p-4 space-y-3 text-center">
              <p className="text-sm font-medium text-white">
                ¿Eliminar este Reel permanentemente?
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="h-9 rounded-lg border border-white/15 px-3 text-xs text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeletePost}
                  className="h-9 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  {deleting ? 'Eliminando...' : t.feed.confirmDelete}
                </button>
              </div>
            </div>
          </div>
        )}

        {reportOpen && (
          <div className="absolute inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleSubmitReport}
              className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[#141210] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-amber-200">Denunciar Reel</h3>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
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
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="h-8 rounded-lg border border-white/10 px-3 text-xs text-[#CBD5E1] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="h-8 rounded-lg bg-amber-600 px-3.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {reportSubmitting ? 'Enviando...' : 'Enviar denuncia'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export const ReelsViewer: React.FC<ReelsViewerProps> = ({
  posts,
  initialPostId,
  currentUser,
  language,
  isFullscreen = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onToggleFullscreen,
  onCloseFullscreen,
  onStartPlayback,
  activeMediaPostId,
  onOpenAuth,
  onSelectAuthor,
  onPostUpdated,
  onPostDeleted,
  onToast,
}) => {
  const t = getTranslations(language);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(() => getPreferredMediaMuted(false));
  const [volume, setVolume] = useState(() => getPreferredMediaVolume(0.85));
  const [autoMutedNotice, setAutoMutedNotice] = useState(false);

  // Comments Drawer State
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<FeedComment | null>(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const commentsPost = posts.find((p) => p.id === commentsPostId) || null;
  const activePost = posts[activeIndex] || null;
  const isExternallyPaused = Boolean(
    activePost && activeMediaPostId && activeMediaPostId !== activePost.id
  );

  // Jump cleanly to initialPostId if requested (e.g. clicking "Ver en Reels" on a Feed video)
  useEffect(() => {
    if (!initialPostId || posts.length === 0) return;
    const idx = posts.findIndex((p) => p.id === initialPostId);
    if (idx >= 0) {
      setActiveIndex(idx);
      const container = scrollerRef.current;
      if (container) {
        const slide = container.querySelector<HTMLElement>(`[data-reel-index="${idx}"]`);
        slide?.scrollIntoView({ behavior: 'auto' });
      }
    }
  }, [initialPostId]);

  // Observe visible Reel slide via IntersectionObserver
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || posts.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const rawIdx = (entry.target as HTMLElement).dataset.reelIndex;
            const parsed = Number(rawIdx);
            if (Number.isInteger(parsed)) {
              setActiveIndex(parsed);
            }
          }
        }
      },
      { root, threshold: 0.6 }
    );

    const slides = root.querySelectorAll('[data-reel-index]');
    slides.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [posts.length]);

  // Auto-fetch next page of Reels when approaching the end
  useEffect(() => {
    if (hasMore && !loadingMore && onLoadMore && posts.length > 0 && activeIndex >= posts.length - 2) {
      onLoadMore();
    }
  }, [activeIndex, posts.length, hasMore, loadingMore, onLoadMore]);

  const scrollToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(posts.length - 1, nextIdx));
      const container = scrollerRef.current;
      if (!container) return;
      const target = container.querySelector<HTMLElement>(`[data-reel-index="${clamped}"]`);
      target?.scrollIntoView({ behavior: 'smooth' });
    },
    [posts.length]
  );

  // Keyboard navigation (ArrowUp / ArrowDown / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key === 'Escape' && isFullscreen && onCloseFullscreen) {
        onCloseFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, scrollToIndex, isFullscreen, onCloseFullscreen]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsPost) return;
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    const content = commentText.trim();
    if (!content || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const res = await apiFetch<{ comments: FeedComment[]; commentsCount: number }>(
        `/api/feed/${encodeURIComponent(commentsPost.id)}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ content, parentCommentId: replyTo?.id }),
        }
      );
      setCommentText('');
      setReplyTo(null);
      onPostUpdated({
        ...commentsPost,
        comments: res.comments,
        commentsCount: res.commentsCount,
      });
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (post: FeedPostView, commentId: string) => {
    try {
      const res = await apiFetch<{ comments: FeedComment[]; commentsCount: number }>(
        `/api/feed/${encodeURIComponent(post.id)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      onPostUpdated({ ...post, comments: res.comments, commentsCount: res.commentsCount });
    } catch (err) {
      if (onToast) {
        onToast(err instanceof Error ? err.message : 'No se pudo eliminar el comentario.');
      }
    }
  };

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 bg-black flex items-center justify-center'
    : 'relative flex h-[calc(100dvh-165px)] min-h-[540px] max-h-[860px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#060609] shadow-2xl';

  const topComments = commentsPost ? commentsPost.comments.filter((c) => !c.parentCommentId) : [];
  const repliesByParent = commentsPost
    ? commentsPost.comments.reduce<Record<string, FeedComment[]>>((acc, c) => {
        if (c.parentCommentId) {
          if (!acc[c.parentCommentId]) acc[c.parentCommentId] = [];
          acc[c.parentCommentId].push(c);
        }
        return acc;
      }, {})
    : {};

  return (
    <div className={containerClass}>
      {/* Top Bar Controls inside Reels */}
      <div className="pointer-events-none absolute top-3 left-3 right-16 z-30 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          {isFullscreen && onCloseFullscreen && (
            <button
              type="button"
              onClick={onCloseFullscreen}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-black/55 border border-white/15 px-3.5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Volver al Feed</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md border border-white/10">
            <Film className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
            <span>Reels</span>
            <span className="text-white/50">·</span>
            <span className="font-mono tabular-nums text-[11px] text-white/75">
              {activeIndex + 1}/{posts.length}
            </span>
          </span>
        </div>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={() => onToggleFullscreen(!isFullscreen)}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className="pointer-events-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/55 border border-white/15 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Main Snap Vertical Reels Scroller */}
      <div className="relative flex-1 h-full flex items-center justify-center overflow-hidden">
        <div
          ref={scrollerRef}
          className="h-full w-full overflow-y-auto snap-y snap-mandatory scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        >
          {posts.map((post, idx) => (
            <ReelSlide
              key={post.id}
              post={post}
              index={idx}
              activeIndex={activeIndex}
              isMuted={isMuted}
              volume={volume}
              autoMutedPrompt={autoMutedNotice && isMuted}
              isExternallyPaused={isExternallyPaused}
              currentUser={currentUser}
              language={language}
              onToggleMute={() => {
                setAutoMutedNotice(false);
                if (isMuted || volume === 0) {
                  setIsMuted(false);
                  setPreferredMediaMuted(false);
                  if (volume === 0) {
                    setVolume(0.8);
                    setPreferredMediaVolume(0.8);
                  }
                } else {
                  setIsMuted(true);
                  setPreferredMediaMuted(true);
                }
              }}
              onVolumeChange={(nextVol) => {
                const clamped = Math.max(0, Math.min(1, nextVol));
                setVolume(clamped);
                setPreferredMediaVolume(clamped);
                if (clamped > 0) {
                  setIsMuted(false);
                  setAutoMutedNotice(false);
                  setPreferredMediaMuted(false);
                } else {
                  setIsMuted(true);
                  setPreferredMediaMuted(true);
                }
              }}
              onEnsurePlayOwnership={onStartPlayback}
              onForceMutedAutoplay={() => {
                setIsMuted(true);
                setAutoMutedNotice(true);
              }}
              onOpenAuth={onOpenAuth}
              onOpenComments={(p) =>
                setCommentsPostId((prev) => (prev === p.id ? null : p.id))
              }
              onSelectAuthor={onSelectAuthor}
              onPostUpdated={onPostUpdated}
              onPostDeleted={(deletedId) => {
                if (commentsPostId === deletedId) setCommentsPostId(null);
                onPostDeleted(deletedId);
              }}
              onToast={onToast}
            />
          ))}
        </div>

        {/* Desktop Up / Down Arrow Controls */}
        {posts.length > 1 && (
          <div className="hidden md:flex flex-col gap-2 absolute left-4 top-1/2 -translate-y-1/2 z-30">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              aria-label="Reel anterior"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md hover:bg-black/80 disabled:opacity-30 cursor-pointer"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={activeIndex >= posts.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
              aria-label="Siguiente Reel"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md hover:bg-black/80 disabled:opacity-30 cursor-pointer"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      {/* Responsive Comments Drawer (Side Panel on Desktop lg:, Bottom Sheet on Mobile) */}
      {commentsPost && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm lg:static lg:inset-auto lg:z-30 lg:w-[370px] lg:h-full lg:bg-transparent lg:backdrop-blur-none">
          <div className="w-full max-h-[76vh] lg:max-h-none lg:h-full flex flex-col rounded-t-3xl lg:rounded-none lg:border-l border-t lg:border-t-0 border-white/15 bg-[#101018] shadow-2xl">
            <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-2.5 mb-1 lg:hidden" />

            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-[#A78BFA]" />
                <h3 className="font-display text-sm font-semibold text-white">
                  {t.feed.comments}
                </h3>
                <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  ({commentsPost.commentsCount})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCommentsPostId(null);
                  setReplyTo(null);
                }}
                aria-label="Cerrar comentarios"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {topComments.length === 0 ? (
                <p className="text-xs text-[#94A3B8] text-center py-8">
                  Aún no hay comentarios. ¡Sé el primero en comentar!
                </p>
              ) : (
                topComments.map((cmt) => {
                  const replies = repliesByParent[cmt.id] || [];
                  const isAuthorOrMod = Boolean(
                    currentUser &&
                      (currentUser.id === cmt.authorUserId ||
                        currentUser.id === commentsPost.authorUserId ||
                        currentUser.role === 'OWNER' ||
                        currentUser.role === 'admin')
                  );
                  return (
                    <div key={cmt.id} className="space-y-2">
                      <div className="rounded-xl border border-white/[0.06] bg-[#161622] p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectAuthor(cmt.authorUserId, undefined, cmt.isOwnerAccount)
                            }
                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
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
                          <div className="flex items-center gap-1.5 text-[10px] text-[#64748B]">
                            <span>{formatRelativeDate(cmt.createdAt, language)}</span>
                            {currentUser && (
                              <button
                                type="button"
                                onClick={() => setReplyTo(cmt)}
                                className="text-[#A78BFA] hover:underline cursor-pointer"
                              >
                                {t.feed.reply}
                              </button>
                            )}
                            {isAuthorOrMod && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(commentsPost, cmt.id)}
                                className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[#E2E8F0] whitespace-pre-wrap break-words">
                          {cmt.content}
                        </p>
                      </div>

                      {replies.length > 0 && (
                        <div className="ml-5 space-y-1.5 border-l border-white/10 pl-3">
                          {replies.map((rep) => (
                            <div
                              key={rep.id}
                              className="rounded-xl border border-white/[0.05] bg-[#13131C] p-2.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <CornerDownRight className="h-3 w-3 text-[#7C3AED] shrink-0" />
                                  <span className="truncate text-xs font-semibold text-white">
                                    {rep.authorAlias}
                                  </span>
                                </div>
                                <span className="text-[10px] text-[#64748B]">
                                  {formatRelativeDate(rep.createdAt, language)}
                                </span>
                              </div>
                              <p className="text-xs text-[#CBD5E1] whitespace-pre-wrap break-words pl-4">
                                {rep.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleAddComment}
              className="border-t border-white/10 bg-[#0D0D14] p-3 space-y-2"
            >
              {replyTo && (
                <div className="flex items-center justify-between rounded-lg bg-[#7C3AED]/15 px-2.5 py-1 text-[11px] text-[#DDD6FE]">
                  <span>
                    Respondiendo a <strong>{replyTo.authorAlias}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="cursor-pointer"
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
                    currentUser ? t.feed.writeComment : 'Inicia sesión para comentar...'
                  }
                  onFocus={() => {
                    if (!currentUser) onOpenAuth();
                  }}
                  className="flex-1 h-10 rounded-xl border border-white/10 bg-[#151521] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim() || commentSubmitting}
                  aria-label={t.feed.sendComment}
                  className="inline-flex h-10 min-w-[44px] items-center justify-center rounded-xl bg-[#7C3AED] px-3.5 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
