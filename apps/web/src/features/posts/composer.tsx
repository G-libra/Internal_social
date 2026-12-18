'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Paperclip, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes } from '@/lib/format';
import type { Brief, Post, Visibility } from '@/lib/types';
import { Button, Input, Select } from '@/components/ui';
import { UserPicker } from '@/components/user-picker';
import { toast } from '@/stores/ui';
import { RichEditor } from './rich-editor';

interface Uploaded { storageKey: string; fileName: string; sizeBytes: number }

export function PostComposer({ groupId, onDone, post }: { groupId?: string; onDone?: () => void; post?: Post }) {
  const qc = useQueryClient();
  const [html, setHtml] = useState(post?.content ?? '');
  const [empty, setEmpty] = useState(!post);
  const [title, setTitle] = useState(post?.title ?? '');
  const [visibility, setVisibility] = useState<Visibility>(groupId ? 'GROUP' : post?.visibility ?? 'INTERNAL');
  const [viewers, setViewers] = useState<Brief[]>([]);
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [link, setLink] = useState('');
  const [noComments, setNoComments] = useState(post?.commentsDisabled ?? false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editing = !!post;

  async function upload(list: FileList | null) {
    if (!list?.length) return;

    const selectedFiles = Array.from(list);
    const remaining = Math.max(0, 10 - files.length);

    if (remaining === 0) {
      toast.error('Bạn chỉ được đính kèm tối đa 10 tệp.');
      if (input.current) input.current.value = '';
      return;
    }

    setUploading(true);

    try {
      const uploaded: Uploaded[] = [];

      for (const file of selectedFiles.slice(0, remaining)) {
        const form = new FormData();
        form.append('file', file);

        const result = await api<Uploaded>('/uploads', { form });
        uploaded.push(result);
      }

      setFiles((current) => [...current, ...uploaded]);

      if (selectedFiles.length > remaining) {
        toast.error('Chỉ tải lên 10 tệp đính kèm. Một số tệp đã được bỏ qua.');
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  }

  async function submit(status: 'PUBLISHED' | 'DRAFT') {
    setBusy(true);
    try {
      if (editing) {
        await api(`/posts/${post.id}`, { method: 'PATCH', body: { content: html, title: title || undefined, commentsDisabled: noComments, ...(files.length ? { attachmentKeys: files.map((f) => f.storageKey) } : {}) } });
      } else {
        await api('/posts', {
          body: {
            content: html, title: title || undefined, status, commentsDisabled: noComments, visibility: groupId ? undefined : visibility, groupId,
            viewerIds: visibility === 'CUSTOM' ? viewers.map((v) => v.id) : undefined,
            attachmentKeys: files.length ? files.map((f) => f.storageKey) : undefined, links: link ? [link] : undefined,
          },
        });
      }
      toast.success(editing ? 'Đã cập nhật bài viết' : status === 'DRAFT' ? 'Đã lưu bản nháp' : 'Đã đăng bài');
      await qc.invalidateQueries({ queryKey: ['feed'] });
      await qc.invalidateQueries({ queryKey: ['post'] });
      onDone?.();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  const noContent = empty && files.length === 0 && !link;
  const needViewers = visibility === 'CUSTOM' && viewers.length === 0;

  return (
    <div className="space-y-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tiêu đề (không bắt buộc)" maxLength={300} aria-label="Tiêu đề" />
      <RichEditor
        value={html}
        onChange={(h, e) => {
          setHtml(h);
          setEmpty(e);
        }}
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((f) => (
            <li key={f.storageKey} className="inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-1 text-xs">
              <Paperclip className="h-3 w-3" />{f.fileName} · {bytes(f.sizeBytes)}
              <button aria-label={`Bỏ ${f.fileName}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X className="h-3 w-3" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.pdf,.docx,.xlsx,.pptx,.zip" />
        <Button type="button" variant="secondary" size="sm" loading={uploading} onClick={() => input.current?.click()}><Paperclip className="h-4 w-4" />Ảnh/Video/Tệp</Button>
        {!editing && !groupId && (
          <Select aria-label="Quyền xem" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} className="w-auto">
            <option value="INTERNAL">Toàn công ty</option><option value="DEPARTMENT">Chỉ phòng ban</option><option value="CUSTOM">Chỉ người được chọn</option>
          </Select>
        )}
        {groupId && <span className="text-sm text-muted">Đăng trong nhóm</span>}
        <label className="ml-auto flex items-center gap-1.5 text-sm"><input type="checkbox" checked={noComments} onChange={(e) => setNoComments(e.target.checked)} />Tắt bình luận</label>
      </div>
      {visibility === 'CUSTOM' && !editing && <UserPicker value={viewers} onChange={setViewers} placeholder="Chọn người được xem bài viết…" />}
      {!editing && <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Liên kết đính kèm (https://…)" type="url" aria-label="Liên kết" />}
      <div className="flex justify-end gap-2">
        {!editing && <Button variant="secondary" disabled={noContent || needViewers} loading={busy} onClick={() => void submit('DRAFT')}>Lưu nháp</Button>}
        <Button disabled={noContent || needViewers || uploading} loading={busy} onClick={() => void submit('PUBLISHED')}>{editing ? 'Lưu thay đổi' : 'Đăng'}</Button>
      </div>
    </div>
  );
}
