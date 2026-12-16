import { SpriteArtwork } from '../illustrations/SpriteArtwork';
import scenes from '../../assets/illustrations/owl-world/reading-scenes.png';
import conceptsSheet from '../../assets/illustrations/owl-world/reading-concepts.png';
import { readingConcepts } from '../../lib/readingConcepts';
import { moduleItemArt } from '../../lib/modulePresentation';
import { PICTURE_SHEETS } from './ModuleLessonArtwork';
import { readingStoryArt } from '../../lib/readingStoryArt';
import storyA from '../../assets/illustrations/owl-world/reading-story-a.png';
import storyB from '../../assets/illustrations/owl-world/reading-story-b.png';
import phraseArt from '../../assets/illustrations/owl-world/reading-phrases.png';
import phraseArtB from '../../assets/illustrations/owl-world/reading-phrases-b.png';

const storySheets = { 'story-a': storyA, 'story-b': storyB, phrase: phraseArt, 'phrase-b': phraseArtB, existing: scenes };

export function ReadingScene({ text }: { text: string }) {
  const story = readingStoryArt(text);
  if (story) return <div className="module-reading-scene" role="img" aria-label={story.description}><SpriteArtwork source={storySheets[story.sheet]} columns={3} rows={3} index={story.index} /></div>;
  const concepts = readingConcepts(text);
  if (concepts.length) return <div className="module-reading-scene module-reading-concepts" aria-label="Mga larawan ng salita">
    {concepts.map(concept=>{
      const picture = concept.custom === undefined ? moduleItemArt(concept.word === 'aklat' ? 'libro' : concept.word,'word').picture : null;
      const sheet = picture ? PICTURE_SHEETS[picture.sheet] : null;
      return <figure key={concept.word}>
        {concept.custom !== undefined ? <SpriteArtwork source={conceptsSheet} columns={3} rows={3} index={concept.custom} /> : sheet && picture ? <SpriteArtwork {...sheet} index={picture.index} /> : null}
        <figcaption>{concept.word}</figcaption>
      </figure>;
    })}
  </div>;
  return <div className="module-reading-scene" aria-hidden="true"><SpriteArtwork source={scenes} columns={3} rows={3} index={8} /></div>;
}
