/** Decorative scenes only: unknown content uses the neutral reading owl. */
export function readingSceneIndex(text: string): number {
  const value = text.toLocaleLowerCase('fil-PH').normalize('NFC');
  if (/ilog|basurahan|kalikasan|kalat/u.test(value)) return 6;
  if (/hardin|halaman|nagtatanim|magtanim|gulay|nagdidilig/u.test(value)) return 4;
  if (/pamilya|nanay|tatay|magulang/u.test(value)) return 2;
  if (/kaibigan|maglaro|naglaro|paglalaro|laro sa parke/u.test(value)) return 3;
  if (/isulat|sumulat|sinulat|pagsulat/u.test(value)) return 7;
  if (/guro|silid.aralan|kaklase/u.test(value)) return 1;
  if (/paaralan|eskwela/u.test(value)) return 5;
  if (/nagbabasa|magbasa|binasa|pagbasa|aklat|kuwento|kwento/u.test(value)) return 0;
  return 8;
}
