import { FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { Button } from './ui/Button.js';
import { Input } from './ui/Input.js';
import { FolderBrowserDialog } from './FolderBrowserDialog.js';

interface Props {
  value: string;
  onChange: (value: string) => void;
  busy?: boolean;
  id?: string;
}

/** Absolute path input plus an in-app folder browser that always opens. */
export function StoragePicker({ value, onChange, busy = false, id = 'storage-location' }: Props) {
  const [browserOpen, setBrowserOpen] = useState(false);

  return (
    <div>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="D:\\InspiringAgent"
          aria-label="Library storage location"
          className="min-w-0 flex-1 font-mono text-[12px]"
        />
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => setBrowserOpen(true)}
          aria-label="Browse for a storage folder"
        >
          <FolderOpen size={15} /> Browse…
        </Button>
      </div>
      <p className="mt-1 text-[12px] text-muted">
        Videos, folders, metadata and analysis live here. Everything stays on this machine.
      </p>
      <FolderBrowserDialog
        open={browserOpen}
        onOpenChange={setBrowserOpen}
        initialPath={value || undefined}
        onSelect={(path) => onChange(path)}
      />
    </div>
  );
}
