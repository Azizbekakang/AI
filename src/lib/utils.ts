import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Language } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatUzs(amount: number, lang: Language = 'uz'): string {
  if (!amount || amount <= 0) {
    return lang === 'en' ? 'Free' : lang === 'ru' ? 'Бесплатно' : 'Bepul';
  }
  return `${new Intl.NumberFormat('uz-UZ').format(amount)} UZS`;
}

export function pickLocalized(
  lang: Language,
  item: { titleUz?: string; titleEn?: string; titleRu?: string; nameUz?: string; nameEn?: string; nameRu?: string; descriptionUz?: string; descriptionEn?: string; descriptionRu?: string },
  field: 'title' | 'name' | 'description' = 'title'
): string {
  if (field === 'name') {
    if (lang === 'en') return item.nameEn || item.nameUz || '';
    if (lang === 'ru') return item.nameRu || item.nameUz || '';
    return item.nameUz || '';
  }
  if (field === 'description') {
    if (lang === 'en') return item.descriptionEn || item.descriptionUz || '';
    if (lang === 'ru') return item.descriptionRu || item.descriptionUz || '';
    return item.descriptionUz || '';
  }
  if (lang === 'en') return item.titleEn || item.titleUz || '';
  if (lang === 'ru') return item.titleRu || item.titleUz || '';
  return item.titleUz || '';
}

export function safeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();

    if (host.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)
        ? `https://www.youtube.com/embed/${id}`
        : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        return parsed.toString();
      }
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)
          ? `https://www.youtube.com/embed/${id}`
          : null;
      }
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `https://www.youtube.com/embed/${v}`;
      }
      return null;
    }
    if (host.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function youtubeWatchUrl(url?: string): string | null {
  const embed = safeEmbedUrl(url);
  if (!embed) return null;
  const m = embed.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{6,20})/);
  return m ? `https://www.youtube.com/watch?v=${m[1]}` : embed;
}

export function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('uz-UZ', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}
