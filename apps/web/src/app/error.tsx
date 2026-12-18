'use client';
import { ErrorState } from '@/components/ui';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="mx-auto max-w-md pt-24"><ErrorState message={`Đã xảy ra lỗi không mong muốn.${error.digest ? ` (mã ${error.digest})` : ''}`} onRetry={reset} /></div>;
}
