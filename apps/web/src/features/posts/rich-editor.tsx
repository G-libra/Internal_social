'use client';
import { Node, mergeAttributes } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { AtSign, Bold, Heading2, Italic, Link2, List, ListOrdered, Smile } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import type { Brief } from '@/lib/types';
import { UserPicker } from '@/components/user-picker';

/** Inline mention atom serialised as <span data-mention="uuid">@Name</span> (what the API expects). */
const Mention = Node.create({
  name: 'mention', group: 'inline', inline: true, atom: true, selectable: false,
  addAttributes() { return { id: { default: null }, label: { default: '' } }; },
  parseHTML() { return [{ tag: 'span[data-mention]', getAttrs: (el) => ({ id: (el as HTMLElement).getAttribute('data-mention'), label: (el as HTMLElement).textContent?.replace(/^@/, '') ?? '' }) }]; },
  renderHTML({ node, HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes, { 'data-mention': node.attrs.id, class: 'mention' }), `@${node.attrs.label}`]; },
});

const EMOJIS = ['😀', '😂', '😍', '👍', '🙏', '🎉', '🔥', '💡', '👏', '❤️', '😢', '😮', '🚀', '✅', '📌', '☕'];

function Btn({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) {
  return <button type="button" onClick={on} aria-label={label} aria-pressed={active} title={label} className={cn('rounded p-1.5 hover:bg-subtle', active && 'bg-primary/15 text-primary')}>{children}</button>;
}

export function RichEditor({ value = '', onChange, placeholder = 'Bạn đang nghĩ gì?', onEditor }: { value?: string; onChange: (html: string, empty: boolean) => void; placeholder?: string; onEditor?: (e: Editor) => void }) {
  const [panel, setPanel] = useState<'emoji' | 'mention' | null>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), Link.configure({ openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'] }), Placeholder.configure({ placeholder }), Mention],
    content: value,
    editorProps: { attributes: { class: 'rich px-3 py-2', role: 'textbox', 'aria-multiline': 'true', 'aria-label': placeholder } },
    onCreate: ({ editor: e }) => onEditor?.(e),
    onUpdate: ({ editor: e }) => onChange(e.getHTML(), e.isEmpty),
  });
  if (!editor) return <div className="skeleton h-28 w-full" />;
  const c = () => editor.chain().focus();
  const link = () => {
    const url = window.prompt('Nhập địa chỉ liên kết (https://…)');
    if (url && /^(https?:\/\/|mailto:)/i.test(url)) c().extendMarkRange('link').setLink({ href: url }).run();
  };
  const addMention = (u: Brief[]) => {
    if (u[0]) c().insertContent([{ type: 'mention', attrs: { id: u[0].id, label: u[0].fullName } }, { type: 'text', text: ' ' }]).run();
    setPanel(null);
  };
  return (
    <div className="rounded-lg border border-line bg-card focus-within:border-primary">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1 py-1">
        <Btn label="In đậm" active={editor.isActive('bold')} on={() => c().toggleBold().run()}><Bold className="h-4 w-4" /></Btn>
        <Btn label="In nghiêng" active={editor.isActive('italic')} on={() => c().toggleItalic().run()}><Italic className="h-4 w-4" /></Btn>
        <Btn label="Tiêu đề" active={editor.isActive('heading', { level: 2 })} on={() => c().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4" /></Btn>
        <Btn label="Danh sách" active={editor.isActive('bulletList')} on={() => c().toggleBulletList().run()}><List className="h-4 w-4" /></Btn>
        <Btn label="Danh sách số" active={editor.isActive('orderedList')} on={() => c().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></Btn>
        <Btn label="Liên kết" active={editor.isActive('link')} on={link}><Link2 className="h-4 w-4" /></Btn>
        <Btn label="Nhắc đến ai đó" on={() => setPanel(panel === 'mention' ? null : 'mention')}><AtSign className="h-4 w-4" /></Btn>
        <Btn label="Emoji" on={() => setPanel(panel === 'emoji' ? null : 'emoji')}><Smile className="h-4 w-4" /></Btn>
      </div>
      {panel === 'emoji' && (
        <div className="flex flex-wrap gap-1 border-b border-line p-2">
          {EMOJIS.map((e) => <button key={e} type="button" className="rounded p-1 text-xl hover:bg-subtle" onClick={() => { c().insertContent(e).run(); setPanel(null); }}>{e}</button>)}
        </div>
      )}
      {panel === 'mention' && <div className="border-b border-line p-2"><UserPicker value={[]} onChange={addMention} single placeholder="Gõ tên người cần nhắc…" /></div>}
      <EditorContent editor={editor} />
    </div>
  );
}
