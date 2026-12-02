import { SpriteArtwork } from '../illustrations/SpriteArtwork';
import { readingSceneIndex } from '../../lib/readingScene';
import scenes from '../../assets/illustrations/owl-world/reading-scenes.png';

export function ReadingScene({ text }: { text: string }) {
  return <div className="module-reading-scene" aria-hidden="true"><SpriteArtwork source={scenes} columns={3} rows={3} index={readingSceneIndex(text)} /></div>;
}
