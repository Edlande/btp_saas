import type { SitePhoto } from '../data/mockData';

export function LogoMark({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21v-6h6v6" />
    </svg>
  );
}

export function DashboardIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function CameraIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

export function MapPinIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

export function ChatIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function LockIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function FileIcon({ className = 'w-[15px] h-[15px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

export function AlertIcon({ className = 'w-[16px] h-[16px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

export function ShieldIcon({ className = 'w-[15px] h-[15px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

export function PhotoThumbnail({ type }: { type: SitePhoto['svgType'] }) {
  if (type === 'slab') {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <rect width="120" height="120" fill="#F3F4F6" />
        <rect x="0" y="76" width="120" height="44" fill="#E5E7EB" />
        <path d="M16 76 L46 42 L106 42 L94 76 Z" fill="#D1D5DB" />
        <line x1="28" y1="76" x2="28" y2="30" stroke="#9CA3AF" strokeWidth="3" />
        <line x1="92" y1="76" x2="92" y2="30" stroke="#9CA3AF" strokeWidth="3" />
        <line x1="20" y1="38" x2="100" y2="38" stroke="#D97706" strokeWidth="2.5" />
      </svg>
    );
  }
  if (type === 'rebar') {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <rect width="120" height="120" fill="#F8FAFC" />
        <rect x="24" y="24" width="72" height="96" fill="#E5E7EB" />
        <line x1="38" y1="24" x2="38" y2="120" stroke="#6B7280" strokeWidth="2" />
        <line x1="60" y1="24" x2="60" y2="120" stroke="#6B7280" strokeWidth="2" />
        <line x1="82" y1="24" x2="82" y2="120" stroke="#6B7280" strokeWidth="2" />
        <line x1="24" y1="52" x2="96" y2="52" stroke="#9CA3AF" strokeWidth="2" />
        <line x1="24" y1="84" x2="96" y2="84" stroke="#9CA3AF" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 120" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="120" fill="#F3F4F6" />
      <rect x="18" y="64" width="36" height="24" rx="3" fill="#D1D5DB" />
      <rect x="60" y="64" width="36" height="24" rx="3" fill="#D1D5DB" />
      <rect x="38" y="38" width="38" height="24" rx="3" fill="#E5E7EB" stroke="#D1D5DB" />
      <circle cx="94" cy="28" r="7" fill="#FEE2E2" stroke="#EF4444" strokeWidth="1.5" />
    </svg>
  );
}
