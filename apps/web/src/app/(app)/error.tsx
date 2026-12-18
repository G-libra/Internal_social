'use client';
import { ErrorState } from '@/components/ui';

export default function SectionError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState message={`Không thể hiển thị trang này. ${error.message}`} onRetry={reset} />;
}
