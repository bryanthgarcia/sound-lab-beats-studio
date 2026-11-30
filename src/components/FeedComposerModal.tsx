import React, { useEffect, useState } from 'react';
import {
  Disc3,
  Image as ImageIcon,
  Music2,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  FeedCategoryTag,
  FeedMediaType,
  FeedPostView,
  LanguageCode,
} from '../types';
import { apiFetch, uploadFeedMediaFile } from '../utils/api';
import { getTranslations } from '../utils/i18n';

interface FeedComposerModalProps {
  isOpen: boolean;
  language: LanguageCode;
  onClose: () => void;
  onPublished: (post: FeedPostView) => void;
}

const VIDEO_TAGS: FeedCategoryTag[] = ['Reel', 'Freestyle', 'Adelanto', 'Canción', 'Otro'];
const AUDIO_TAGS: FeedCategoryTag[] = [
  'Canción',
  'Demo / Maqueta',
  'Adelanto',
  'Instrumental',
  'Freestyle',
  'Otro',
];

export const FeedComposerModal: React.FC<FeedComposerModalProps> = ({
  isOpen,
  language,
  onClose,
  onPublished,
}) => {
  const t = getTranslations(language);

  const [mediaType, setMediaType] = useState<FeedMediaType>('video');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [mediaDurationSec, setMediaDurationSec] = useState<number | undefined>(undefined);

  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [categoryTag, setCategoryTag] = useState<string>('Reel');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, submitting, onClose]);

  useEffect(() => {
    return () => {
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [mediaPreviewUrl, coverPreviewUrl]);

  if (!isOpen) return null;

  const handleSwitchType = (next: FeedMediaType) => {
    if (submitting) return;
    setMediaType(next);
    setCategoryTag(next === 'video' ? 'Reel' : 'Canción');
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaFile(null);
    setMediaPreviewUrl(null);
    setMediaDurationSec(undefined);
    setErrorMsg(null);
  };

  const handleSelectMedia = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;

    const maxBytes = mediaType === 'video' ? 60 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      setErrorMsg(
        `El archivo supera el límite máximo permitido de ${mb} MB para ${
          mediaType === 'video' ? 'video' : 'audio'
        }.`
      );
      return;
    }

    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    const objUrl = URL.createObjectURL(file);
    setMediaFile(file);
    setMediaPreviewUrl(objUrl);

    const el = document.createElement(mediaType === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const dur = Math.round(el.duration || 0);
      setMediaDurationSec(dur > 0 ? dur : undefined);
      if (mediaType === 'video' && dur > 300) {
        setErrorMsg('El video supera los 5 minutos permitidos (300 segundos).');
      } else if (mediaType === 'audio' && dur > 600) {
        setErrorMsg('El audio supera los 10 minutos permitidos (600 segundos).');
      }
    };
    el.src = objUrl;
  };

  const handleSelectCover = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('La portada supera el límite máximo de 8 MB.');
      return;
    }
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!mediaFile) {
      setErrorMsg('Selecciona un archivo de video o audio antes de publicar.');
      return;
    }
    if (mediaType === 'video' && mediaDurationSec && mediaDurationSec > 300) {
      setErrorMsg('El video supera los 5 minutos máximos permitidos.');
      return;
    }
    if (mediaType === 'audio' && mediaDurationSec && mediaDurationSec > 600) {
      setErrorMsg('El audio supera los 10 minutos máximos permitidos.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedMedia = await uploadFeedMediaFile(
        mediaFile,
        mediaType === 'video' ? 'video' : 'audio'
      );
      let uploadedCoverUrl: string | undefined;
      if (coverFile) {
        const uploadedCover = await uploadFeedMediaFile(coverFile, 'cover');
        uploadedCoverUrl = uploadedCover.url;
      }

      const res = await apiFetch<{ post: FeedPostView }>('/api/feed', {
        method: 'POST',
        body: JSON.stringify({
          mediaType,
          mediaUrl: uploadedMedia.url,
          coverUrl: uploadedCoverUrl,
          title: title.trim() || undefined,
          categoryTag,
          description: description.trim(),
          durationSec: mediaDurationSec,
        }),
      });

      onPublished(res.post);
      // Reset fields after success
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
      setMediaFile(null);
      setMediaPreviewUrl(null);
      setCoverFile(null);
      setCoverPreviewUrl(null);
      setTitle('');
      setDescription('');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible subir y publicar el contenido.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const tagOptions = mediaType === 'video' ? VIDEO_TAGS : AUDIO_TAGS;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111119] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-[#151522] p-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>{t.feed.freeBadge}</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-white">
              {t.feed.composerTitle}
            </h2>
            <p className="text-xs text-[#94A3B8]">{t.feed.composerSubtitle}</p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg border border-white/10 bg-[#1B1B29] p-2 text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Media Type Selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleSwitchType('video')}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                mediaType === 'video'
                  ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white shadow-[0_0_18px_rgba(124,58,237,0.25)]'
                  : 'border-white/10 bg-[#161622] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Video className="h-4 w-4 text-[#A78BFA]" />
              <span>{t.feed.mediaTypeVideo}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchType('audio')}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                mediaType === 'audio'
                  ? 'border-[#60A5FA] bg-[#2563EB]/20 text-white shadow-[0_0_18px_rgba(59,130,246,0.25)]'
                  : 'border-white/10 bg-[#161622] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Music2 className="h-4 w-4 text-[#60A5FA]" />
              <span>{t.feed.mediaTypeAudio}</span>
            </button>
          </div>

          {/* Primary File Dropzone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#7C3AED]/45 bg-[#151524] p-4 text-center hover:border-[#7C3AED] transition-colors cursor-pointer">
              <Upload className="h-5 w-5 text-[#A78BFA]" />
              <span className="text-xs font-medium text-white">
                {mediaFile ? mediaFile.name : t.feed.selectMediaFile}
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                {mediaType === 'video'
                  ? 'MP4, WebM, MOV (máx. 60 MB)'
                  : 'MP3, WAV, OGG, M4A, AAC (máx. 25 MB)'}
              </span>
              <input
                type="file"
                accept={
                  mediaType === 'video'
                    ? 'video/mp4,video/webm,video/quicktime'
                    : 'audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac'
                }
                className="hidden"
                onChange={(e) => handleSelectMedia(e.target.files?.[0])}
              />
            </label>

            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#13131E] p-4 text-center hover:border-[#60A5FA]/60 transition-colors cursor-pointer">
              <ImageIcon className="h-5 w-5 text-[#60A5FA]" />
              <span className="text-xs font-medium text-white">
                {coverFile ? coverFile.name : t.feed.selectCoverFile}
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                JPG, PNG, WebP (máx. 8 MB)
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleSelectCover(e.target.files?.[0])}
              />
            </label>
          </div>

          {/* Live Preview */}
          {mediaPreviewUrl && (
            <div className="rounded-xl border border-white/10 bg-[#0B0B11] p-3.5 space-y-2.5">
              <p className="text-[11px] font-medium text-[#60A5FA]">{t.feed.previewLabel}</p>
              {mediaType === 'video' ? (
                <video
                  src={mediaPreviewUrl}
                  poster={coverPreviewUrl || undefined}
                  controls
                  playsInline
                  className="w-full max-h-64 rounded-lg bg-black object-contain"
                />
              ) : (
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-lg overflow-hidden border border-white/10 bg-[#171725] shrink-0 flex items-center justify-center">
                    {coverPreviewUrl ? (
                      <img
                        src={coverPreviewUrl}
                        alt="Portada"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Disc3 className="h-6 w-6 text-[#A78BFA]" />
                    )}
                  </div>
                  <audio src={mediaPreviewUrl} controls className="w-full h-10" />
                </div>
              )}
            </div>
          )}

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.feed.titleLabel}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder={t.feed.titlePlaceholder}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.feed.categoryLabel}
              </label>
              <select
                value={categoryTag}
                onChange={(e) => setCategoryTag(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              >
                {tagOptions.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
              {t.feed.descriptionLabel}
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              placeholder={t.feed.descriptionPlaceholder}
              className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-[#94A3B8] leading-relaxed">{t.feed.limitsNote}</p>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-10 rounded-xl border border-white/15 bg-[#171724] px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !mediaFile}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer shadow-lg"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? t.feed.publishing : t.feed.publish}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
