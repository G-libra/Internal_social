'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button, Modal, Select, Textarea } from '@/components/ui';
import { toast } from '@/stores/ui';

const REASONS = [
  ['SPAM', 'Spam'], ['INAPPROPRIATE', 'Nội dung không phù hợp'], ['HARASSMENT', 'Quấy rối'], ['MISINFORMATION', 'Thông tin sai'],
  ['POLICY_VIOLATION', 'Vi phạm chính sách nội bộ'], ['OTHER', 'Khác'],
] as const;

export function ReportDialog({ target, onClose }: { target: { type: 'POST' | 'COMMENT' | 'USER'; id: string } | null; onClose: () => void }) {
  const [reason, setReason] = useState<string>('SPAM');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!target) return;
    setBusy(true);
    try {
      await api('/reports', { body: { targetType: target.type, targetId: target.id, reason, details: details || undefined } });
      toast.success('Cảm ơn bạn. Báo cáo đã được gửi tới bộ phận kiểm duyệt.');
      setDetails(''); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal open={!!target} onClose={onClose} title="Báo cáo nội dung">
      <div className="space-y-3">
        <Select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Lý do">
          {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Mô tả thêm (không bắt buộc)" maxLength={2000} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={() => void send()}>Gửi báo cáo</Button></div>
      </div>
    </Modal>
  );
}
