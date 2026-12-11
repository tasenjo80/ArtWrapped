import type { Artwork, LibrarySummary } from '@artwrapped/core';

export interface DemoArtwork extends Artwork {
  image: string;
}

export interface DemoSummary extends LibrarySummary {
  images: number;
  bySource: Record<string, number>;
}

export interface DemoBundle {
  generatedAt: string;
  summary: DemoSummary;
  artworks: DemoArtwork[];
}

export function imageUrl(artwork: DemoArtwork): string {
  return `${import.meta.env.BASE_URL}${artwork.image}`;
}

export async function loadDemo(): Promise<DemoBundle> {
  const response = await fetch(`${import.meta.env.BASE_URL}demo/demo.json`);
  if (!response.ok) {
    throw new Error(`Could not load the demo bundle (${response.status})`);
  }
  return (await response.json()) as DemoBundle;
}
