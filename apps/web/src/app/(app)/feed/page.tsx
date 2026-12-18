'use client';

import { useState } from 'react';
import { Tabs } from '@/components/ui';
import { Feed, ComposerPrompt } from '@/features/posts/feed';

export default function FeedPage() {
  const [tab, setTab] = useState<'feed' | 'drafts'>('feed');

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="page-title">Bảng tin nội bộ</h1>
          <p className="description mt-1">
            Cập nhật thông tin, chia sẻ ý tưởng và kết nối cùng đồng nghiệp.
          </p>
        </div>

        <ComposerPrompt />
      </div>

      <div className="border-b border-line">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'feed', label: 'Mới nhất' },
            { id: 'drafts', label: 'Bản nháp của tôi' },
          ]}
        />
      </div>

      <Feed
        key={tab}
        params={{ scope: tab }}
        showPinned={tab === 'feed'}
      />
    </div>
  );
}