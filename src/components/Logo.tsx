import React from 'react';

interface LogoProps {
  onClick?: () => void;
}

export const Logo: React.FC<LogoProps> = ({ onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-md py-1 whitespace-nowrap shrink-0 cursor-pointer"
      aria-label="Sound Lab Beats - Ir al inicio"
    >
      <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[#151520] border border-white/10 group-hover:border-[#7C3AED]/60 transition-colors duration-200">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-white"
        >
          <rect x="3" y="9" width="2.2" height="6" rx="1.1" fill="#60A5FA" />
          <rect x="7.5" y="5" width="2.2" height="14" rx="1.1" fill="#8B5CF6" />
          <rect x="12" y="3" width="2.2" height="18" rx="1.1" fill="#F8FAFC" />
          <rect x="16.5" y="6.5" width="2.2" height="11" rx="1.1" fill="#8B5CF6" />
          <rect x="20.5" y="10" width="1.8" height="4" rx="0.9" fill="#60A5FA" />
        </svg>
      </span>
      <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
        Sound Lab Beats
      </span>
    </button>
  );
};
