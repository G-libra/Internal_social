
'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { Header } from '@/components/layout/header';
import {
  BottomNav,
  LeftNav,
  RightSidebar,
} from '@/components/layout/sidebars';

import { Modal, Spinner } from '@/components/ui';
import { PostComposer } from '@/features/posts/composer';

import { api, refreshSession } from '@/lib/api';
import { connectSocket } from '@/lib/socket';

import type { Brief } from '@/lib/types';

import { useAuth } from '@/stores/auth';
import { useUi } from '@/stores/ui';

/**
 * Authenticated application shell.
 *
 * Responsibilities:
 * - Restore authentication session
 * - Protect authenticated routes
 * - Initialize realtime connection
 * - Render global navigation
 * - Render global post composer
 */

export default function AppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();

  const status = useAuth((s) => s.status);

  const {
    composerOpen,
    openComposer,
  } = useUi();

  const isAdmin = path.startsWith('/admin');
  const isMessages = path.startsWith('/messages');

  useEffect(() => {
    if (status === 'loading') {
      void refreshSession().then((ok) => {
        if (!ok) {
          useAuth.getState().clear();
        }
      });
    }

    if (status === 'anon') {
      router.replace(
        `/login?next=${encodeURIComponent(path)}`
      );
    }
  }, [status, router, path]);

  useEffect(() => {
    if (status === 'authed') {
      connectSocket(qc);
    }
  }, [status, qc]);

  useQuery({
    queryKey: ['presence-seed'],
    enabled: status === 'authed',

    queryFn: async () => {
      const users = await api<Brief[]>('/presence/online');

      useUi.getState().seedOnline(
        users.map((user) => user.id)
      );

      return users;
    },
  });

  if (status !== 'authed') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Accessibility */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-lg focus:bg-card focus:p-3"
      >
        Bỏ qua điều hướng
      </a>

      {/* Global Header */}
      <Header />

      {/* Main Application Container */}
      <div
        className={[
          'mx-auto grid w-full max-w-[1600px]',
          'grid-cols-1 gap-5',
          'px-3 py-4 pb-24',
          'sm:px-5 md:px-6 md:py-6 md:pb-8',
          !isMessages
            ? 'md:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_300px]'
            : 'md:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)]',
        ].join(' ')}
      >
        {/* Left Navigation */}
        <aside className="hidden min-w-0 md:block">
          <div className="sticky top-[84px]">
            <LeftNav admin={isAdmin} />
          </div>
        </aside>

        {/* Main Content */}
        <main
          id="main"
          className="min-w-0 space-y-5"
        >
          {children}
        </main>

        {/* Right Sidebar */}
        {!isMessages && !isAdmin && (
          <aside className="hidden min-w-0 xl:block">
            <div className="sticky top-[84px]">
              <RightSidebar />
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Navigation */}
      <BottomNav />

      {/* Global Post Composer */}
      <Modal
        open={composerOpen}
        onClose={() => openComposer(false)}
        title="Tạo bài viết"
        wide
      >
        <PostComposer
          onDone={() => openComposer(false)}
        />
      </Modal>
    </div>
  );
}
