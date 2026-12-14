import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  formatDateForPrecision,
  type ArtworkListItem,
} from '@artwrapped/core';

const SOURCE_LABELS: Record<string, string> = {
  exif: 'EXIF',
  xmp: 'XMP',
  filename: 'Filename',
  folder: 'Folder',
  birthtime: 'Created',
  mtime: 'Modified',
  manual: 'Manual',
  unknown: 'Undated',
};

function SourceBadge({ artwork }: { artwork: ArtworkListItem }): ReactNode {
  const label = artwork.date ? SOURCE_LABELS[artwork.dateSource] ?? artwork.dateSource : 'Undated';
  const confidence = artwork.date ? Math.round(artwork.dateConfidence * 100) : 0;
  return (
    <span className={`source-badge source-${artwork.dateSource}`}>
      {label}
      {artwork.date && <span className="source-confidence">{confidence}%</span>}
    </span>
  );
}

function ArtworkCard({
  artwork,
  imageUrl,
}: {
  artwork: ArtworkListItem;
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') => string;
}): ReactNode {
  return (
    <article
      className={`artwork-card${artwork.excluded ? ' is-excluded' : ''}`}
      title={artwork.exclusionReason ?? artwork.relativePath}
    >
      <div className="thumb-wrap">
        <img
          src={imageUrl(artwork.id, 'thumb')}
          alt=""
          loading="lazy"
          decoding="async"
        />
        {artwork.excluded && <span className="excluded-label">Excluded</span>}
      </div>
      <div className="artwork-info">
        <div className="artwork-date">
          {artwork.date
            ? formatDateForPrecision(artwork.date, artwork.datePrecision)
            : 'Undated'}
        </div>
        <div className="badge-row">
          <SourceBadge artwork={artwork} />
          {artwork.isCapture && <span className="capture-badge">captured</span>}
          {artwork.hidden && <span className="capture-badge">hidden</span>}
          {artwork.favorite && <span className="capture-badge">favourite</span>}
          {artwork.duplicateOf && <span className="capture-badge">duplicate</span>}
        </div>
        <div className="artwork-name">{artwork.fileName}</div>
      </div>
    </article>
  );
}

interface LibraryGridProps {
  items: ArtworkListItem[];
  total: number;
  resetKey: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') => string;
}

export function LibraryGrid({
  items,
  total,
  resetKey,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  imageUrl,
}: LibraryGridProps): ReactNode {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const columns = width >= 1180 ? 6 : width >= 860 ? 5 : width >= 640 ? 3 : 2;
  const rowHeight = width >= 760 ? 335 : 305;
  const rowCount = Math.ceil(total / columns);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 6,
  });

  useEffect(() => {
    virtualizer.scrollToOffset(0);
  }, [resetKey, virtualizer]);

  const virtualRows = virtualizer.getVirtualItems();

  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    const last = virtualRows.at(-1);
    if (!last) return;
    if ((last.index + 1) * columns >= items.length - columns * 2) {
      fetchNextPage();
    }
  }, [
    columns,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    items.length,
    virtualRows,
  ]);

  return (
    <div className="library-grid-scroll" ref={scrollRef}>
      <div
        className="library-grid-canvas"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualRows.map((virtualRow) => {
          const start = virtualRow.index * columns;
          const rowItems = items.slice(start, start + columns);
          return (
            <div
              key={virtualRow.key}
              className="artwork-grid virtual-row"
              style={{
                transform: `translateY(${virtualRow.start}px)`,
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                height: `${rowHeight - 16}px`,
              }}
            >
              {Array.from({ length: columns }, (_, column) => {
                const artwork = rowItems[column];
                return artwork ? (
                  <ArtworkCard
                    key={artwork.id}
                    artwork={artwork}
                    imageUrl={imageUrl}
                  />
                ) : (
                  <div className="artwork-card artwork-skeleton" key={column} />
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
