'use client';
import DOMPurify from 'dompurify';
import { useMemo } from 'react';

/** The API already sanitises rich text; this is a second, client-side layer (defence in depth). */
export function SafeHtml({ html, className = '' }: { html: string; className?: string }) {
  const clean = useMemo(
    () => (typeof window === 'undefined' ? '' : DOMPurify.sanitize(html, { ALLOWED_ATTR: ['href', 'target', 'rel', 'data-mention', 'data-hashtag'], ADD_ATTR: ['target'] })),
    [html],
  );
  return <div className={`rich break-words ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}
