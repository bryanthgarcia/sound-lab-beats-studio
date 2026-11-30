import React from 'react';
import { ExternalLink, Globe, Instagram, Music2, Youtube } from 'lucide-react';
import type { SocialLink, SocialPlatform } from '../types';

export const SocialPlatformIcon: React.FC<{ platform: SocialPlatform; className?: string }> = ({
  platform,
  className = 'h-4 w-4',
}) => {
  switch (platform) {
    case 'Instagram':
      return <Instagram className={className} aria-hidden="true" />;
    case 'YouTube':
      return <Youtube className={className} aria-hidden="true" />;
    case 'Spotify':
    case 'SoundCloud':
      return <Music2 className={className} aria-hidden="true" />;
    case 'TikTok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M16.5 3c.6 2.1 2 3.6 4 4v3.2c-1.5-.1-2.9-.5-4-1.3v6.2a5.5 5.5 0 1 1-4.8-5.5v3.2a2.4 2.4 0 1 0 1.7 2.3V3h3.1z" />
        </svg>
      );
    case 'Facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M13.5 21v-8.2h2.7l.4-3.2h-3.1V7.6c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.4v3.2h2.7V21h3.4z" />
        </svg>
      );
    case 'X':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.2 3H21l-6.6 7.5L22 21h-6l-4.7-6.1L6 21H3.2l7-8L2.8 3h6.1l4.2 5.6L18.2 3z" />
        </svg>
      );
    default:
      return <Globe className={className} aria-hidden="true" />;
  }
};

interface SocialLinksBarProps {
  links: SocialLink[];
  emptyMessage?: string;
}

export const SocialLinksBar: React.FC<SocialLinksBarProps> = ({
  links,
  emptyMessage,
}) => {
  if (!links || links.length === 0) {
    return emptyMessage ? (
      <p className="text-xs text-[#64748B]">{emptyMessage}</p>
    ) : null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-[#151520] px-3 text-xs font-medium text-[#E2E8F0] hover:border-[#7C3AED]/60 hover:text-white transition-colors"
        >
          <SocialPlatformIcon platform={link.platform} className="h-3.5 w-3.5 text-[#A78BFA]" />
          <span>{link.handle}</span>
          <ExternalLink className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
};
