import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, Folder } from 'lucide-react';
import { Button } from './Button.js';
import type { Folder as FolderType } from '../../api/client.js';

export function FolderPicker({
  folders,
  value,
  onChange,
  label = 'Choose folder',
  allowAll = false,
}: {
  folders: FolderType[];
  value: string | null;
  onChange: (id: string) => void;
  label?: string;
  allowAll?: boolean;
}) {
  const selected = folders.find((folder) => folder.id === value);
  const shown = allowAll && !value ? 'All categories' : selected?.name ?? label;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="secondary" size="sm" className="justify-between gap-3">
          <span className="flex items-center gap-2 truncate">
            <Folder size={14} className="text-accent" />
            <span className="truncate">{shown}</span>
          </span>
          <ChevronDown size={14} className="text-muted" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-[60] max-h-[320px] min-w-[240px] overflow-y-auto rounded-[var(--radius-control)] border border-border bg-raised p-1 shadow-2xl"
        >
          { folders.length === 0 && !allowAll ? (
            <div className="px-3 py-2 text-[13px] text-muted">No folders yet — create one first.</div>
          ) : null}
          {allowAll ? (
            <DropdownMenu.Item className="menu-item" onSelect={() => onChange('')}>
              <Folder size={14} /> All categories
              {!value ? <Check size={13} className="ml-auto text-accent" /> : null}
            </DropdownMenu.Item>
          ) : null}
          {folders.map((folder) => (
            <DropdownMenu.Item
              key={folder.id}
              onSelect={() => onChange(folder.id)}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-[13px] text-text outline-none data-[highlighted]:bg-accent/15"
            >
              <Folder size={13} className="shrink-0 text-muted" />
              <span className="truncate">{folder.path}</span>
              {folder.id === value ? <Check size={13} className="ml-auto text-accent" /> : null}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
