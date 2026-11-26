import { ChevronRight, Home } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Folder } from '../api/client.js';

export function Breadcrumbs({ folders }: { folders: Folder[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[13px] text-muted">
      <Link to="/" className="flex items-center gap-1 rounded px-1 hover:text-text" aria-label="Library home">
        <Home size={14} />
        <span>Library</span>
      </Link>
      {folders.map((folder) => (
        <span key={folder.id} className="flex items-center gap-1">
          <ChevronRight size={13} aria-hidden="true" />
          <Link to={`/folder/${folder.id}`} className="rounded px-1 hover:text-text">
            {folder.emoji ? `${folder.emoji} ` : ''}
            {folder.name}
          </Link>
        </span>
      ))}
    </nav>
  );
}
