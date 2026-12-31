import type { Exercise } from './types';

type SearchableExercise = Pick<Exercise, 'id' | 'name' | 'muscle_group' | 'equipment' | 'pattern' | 'goal' | 'notes'>;
type CatalogSearchableExercise = SearchableExercise & Pick<Exercise, 'is_custom' | 'is_archived' | 'catalog_meta'>;

interface SearchToken {
  value: string;
  weight: number;
}

interface AliasGroup {
  phrases: string[];
  related?: string[];
  requireAny?: string[];
  exclude?: string[];
}

const STOP_WORDS = new Set([
  'в', 'во', 'на', 'с', 'со', 'для', 'и', 'из', 'к', 'ко', 'по', 'под', 'над', 'при', 'через',
  'the', 'a', 'an', 'of', 'to', 'with', 'on', 'in', 'for',
]);

const GENERAL_TOKENS = new Set([
  'жим', 'тяга', 'подъем', 'сгиб', 'разгиб', 'упражн', 'движен', 'тренажер', 'блок',
]);

const MOVEMENT_TOKENS = new Set([
  'жим', 'тяга', 'подъем', 'сгиб', 'разгиб', 'мост', 'присед', 'выпад', 'отвед', 'привед',
  'развед', 'свед', 'вращен', 'скручиван',
]);

// Adding a synonym only requires extending this data; scoring code stays unchanged.
const ALIAS_GROUPS: AliasGroup[] = [
  { phrases: ['ноги', 'нога', 'ног', 'нижняя часть тела'] },
  { phrases: ['икры', 'икроножные', 'голень', 'голени', 'подъем на носки'], related: ['ноги', 'нижняя часть ноги'] },
  { phrases: ['тренажер', 'станок', 'машина'] },
  { phrases: ['блок', 'блочный', 'кроссовер', 'трос'] },
  { phrases: ['ягодичный мост', 'ягодичный мостик', 'подъем таза', 'hip thrust'] },
  { phrases: ['разгибание ног', 'разгибание голени', 'leg extension'] },
  { phrases: ['сгибание ног', 'сгибание голени', 'leg curl'] },
  { phrases: ['жим ногами', 'жим платформы', 'leg press'] },
  { phrases: ['тяга сверху', 'верхняя тяга', 'верхний блок', 'lat pulldown'], requireAny: ['тяга', 'pulldown'] },
  { phrases: ['тяга снизу', 'нижняя тяга', 'нижний блок', 'low row'], requireAny: ['тяга', 'row'] },
  { phrases: ['разведение', 'разведения', 'махи'] },
  { phrases: ['сведение', 'сведения', 'бабочка', 'pec deck'] },
  { phrases: ['бицепс', 'сгибание рук', 'подъем на бицепс'], exclude: ['бедро', 'бедра'] },
  { phrases: ['трицепс', 'разгибание рук'] },
  { phrases: ['ягодицы', 'ягодичные', 'ягодичная'], related: ['таз', 'бедра'] },
  { phrases: ['спина', 'широчайшие', 'латы'] },
  { phrases: ['грудь', 'грудные', 'пекторальные'] },
  { phrases: ['плечи', 'дельты', 'дельтовидные'] },
  { phrases: ['гантели', 'гантель', 'гантельный'] },
  { phrases: ['штанга', 'гриф', 'barbell'] },
  { phrases: ['без оборудования', 'собственный вес', 'bodyweight'] },
  { phrases: ['гиря', 'гири', 'гиревой', 'kettlebell'] },
  { phrases: ['резинка', 'эспандер', 'лента', 'band', 'tube'], related: ['эластическое сопротивление'] },
  { phrases: ['trx', 'петли', 'подвесные петли', 'suspension trainer'] },
  { phrases: ['трэп гриф', 'трап гриф', 'hex bar', 'trap bar'], related: ['штанга', 'гриф'] },
  { phrases: ['сани', 'sled'] },
  { phrases: ['канаты', 'боевые канаты', 'battle ropes'] },
  { phrases: ['предплечья', 'кисти', 'хват'], related: ['руки'] },
  { phrases: ['сгибатели бедра', 'подвздошно поясничная', 'илиопсоас'], related: ['бедро'] },
  { phrases: ['отводящие', 'абдукторы', 'средняя ягодичная'], related: ['ягодицы'] },
];

const CATALOG_ALIAS_GROUPS: AliasGroup[] = [
  ...ALIAS_GROUPS,
  {
    phrases: ['тяга верхнего блока', 'верхний блок', 'верхняя тяга', 'вертикальная тяга', 'lat pulldown'],
    requireAny: ['тяга', 'pulldown'],
  },
  { phrases: ['гиперэкстензия', 'гиперекстензия', 'гипер', 'hyperextension'] },
  { phrases: ['машина смита', 'тренажер смита', 'смит', 'smith'] },
];

const RUSSIAN_SUFFIXES = [
  'иями', 'ями', 'ами', 'его', 'ого', 'ему', 'ому', 'ыми', 'ими', 'ией', 'ией', 'ание', 'ение',
  'иях', 'ах', 'ях', 'ую', 'юю', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ый', 'ий', 'ой', 'ых', 'их',
  'ами', 'ями', 'ов', 'ев', 'ом', 'ем', 'ам', 'ям', 'ы', 'и', 'а', 'я', 'у', 'ю', 'е', 'о',
];

export const normalizeExerciseSearchText = (value: string) => value
  .toLocaleLowerCase('ru-RU')
  .replace(/ё/g, 'е')
  .replace(/[^a-zа-я0-9]+/gi, ' ')
  .trim()
  .replace(/\s+/g, ' ')
  .replace(/(^| )рдл(?= |$)/g, '$1rdl');

const stemToken = (token: string) => {
  if (token.length < 4) return token;
  const suffix = RUSSIAN_SUFFIXES.find(candidate => token.endsWith(candidate) && token.length - candidate.length >= 3);
  return suffix ? token.slice(0, -suffix.length) : token;
};

export const tokenizeExerciseSearch = (value: string) => normalizeExerciseSearchText(value)
  .split(' ')
  .filter(token => token && !STOP_WORDS.has(token))
  .map(stemToken);

const levenshteinDistance = (left: string, right: string) => {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = Math.min(
        current[rightIndex - 1]! + 1,
        previous[rightIndex]! + 1,
        previous[rightIndex - 1]! + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[right.length]!;
};

const tokenSimilarity = (queryToken: string, candidateToken: string) => {
  if (queryToken === candidateToken) return 1;
  const shortestLength = Math.min(queryToken.length, candidateToken.length);
  if (shortestLength >= 4 && (queryToken.startsWith(candidateToken) || candidateToken.startsWith(queryToken))) return 0.86;
  if (shortestLength >= 5) {
    const distance = levenshteinDistance(queryToken, candidateToken);
    if (distance === 1) return 0.76;
    if (shortestLength >= 7 && distance === 2) return 0.58;
  }
  return 0;
};

const uniqueSearchTokens = (tokens: SearchToken[]) => {
  const strongest = new Map<string, number>();
  tokens.forEach(token => strongest.set(token.value, Math.max(strongest.get(token.value) ?? 0, token.weight)));
  return [...strongest].map(([value, weight]) => ({ value, weight }));
};

const addFieldTokens = (target: SearchToken[], value: string | null | undefined, weight: number) => {
  tokenizeExerciseSearch(value ?? '').forEach(token => target.push({ value: token, weight }));
};

const buildCandidateTokens = (exercise: SearchableExercise, aliasGroups = ALIAS_GROUPS) => {
  const tokens: SearchToken[] = [];
  addFieldTokens(tokens, exercise.name, 6);
  addFieldTokens(tokens, exercise.equipment, 3.2);
  addFieldTokens(tokens, exercise.pattern, 2.8);
  addFieldTokens(tokens, exercise.muscle_group, 2.4);
  addFieldTokens(tokens, exercise.goal, 1.4);
  addFieldTokens(tokens, exercise.notes, 1.2);

  const searchableText = normalizeExerciseSearchText([
    exercise.name,
    exercise.muscle_group,
    exercise.equipment,
    exercise.pattern,
    exercise.goal,
  ].filter(Boolean).join(' '));
  const searchableTokens = new Set(tokenizeExerciseSearch(searchableText));

  aliasGroups.forEach(group => {
    const excluded = group.exclude?.some(term => tokenizeExerciseSearch(term).some(token => searchableTokens.has(token)));
    if (excluded) return;
    const meetsRequirement = !group.requireAny || group.requireAny.some(term =>
      tokenizeExerciseSearch(term).some(token => searchableTokens.has(token))
    );
    if (!meetsRequirement) return;
    const matchesGroup = group.phrases.some(phrase => {
      const phraseTokens = tokenizeExerciseSearch(phrase);
      return phraseTokens.length > 0 && phraseTokens.every(token => searchableTokens.has(token));
    });
    if (!matchesGroup) return;
    group.phrases.forEach(phrase => addFieldTokens(tokens, phrase, 4.5));
    group.related?.forEach(phrase => addFieldTokens(tokens, phrase, 2.1));
  });

  return uniqueSearchTokens(tokens);
};

const tokenizeRawExerciseSearch = (value: string) => normalizeExerciseSearchText(value)
  .split(' ')
  .filter(token => token && !STOP_WORDS.has(token));

const damerauLevenshteinDistance = (left: string, right: string) => {
  const matrix = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let leftIndex = 0; leftIndex <= left.length; leftIndex += 1) matrix[leftIndex]![0] = leftIndex;
  for (let rightIndex = 0; rightIndex <= right.length; rightIndex += 1) matrix[0]![rightIndex] = rightIndex;

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      matrix[leftIndex]![rightIndex] = Math.min(
        matrix[leftIndex - 1]![rightIndex]! + 1,
        matrix[leftIndex]![rightIndex - 1]! + 1,
        matrix[leftIndex - 1]![rightIndex - 1]! + substitutionCost,
      );
      if (
        leftIndex > 1 && rightIndex > 1 &&
        left[leftIndex - 1] === right[rightIndex - 2] &&
        left[leftIndex - 2] === right[rightIndex - 1]
      ) {
        matrix[leftIndex]![rightIndex] = Math.min(
          matrix[leftIndex]![rightIndex]!,
          matrix[leftIndex - 2]![rightIndex - 2]! + 1,
        );
      }
    }
  }
  return matrix[left.length]![right.length]!;
};

interface CatalogQueryToken {
  raw: string;
  stem: string;
}

interface CatalogCandidateIndex {
  signature: string;
  normalizedName: string;
  nameTokens: Set<string>;
  tokens: SearchToken[];
}

const catalogIndexCache = new WeakMap<object, CatalogCandidateIndex>();

const buildCatalogCandidateIndex = (exercise: CatalogSearchableExercise) => {
  const signature = [
    exercise.name,
    exercise.muscle_group,
    exercise.equipment,
    exercise.pattern,
    exercise.goal,
    exercise.notes,
  ].join('\u0000');
  const cached = catalogIndexCache.get(exercise);
  if (cached?.signature === signature) return cached;

  const weightedTokens = buildCandidateTokens(exercise, CATALOG_ALIAS_GROUPS);
  const rawFields: Array<[string | null | undefined, number]> = [
    [exercise.name, 6],
    [exercise.equipment, 3.2],
    [exercise.pattern, 2.8],
    [exercise.muscle_group, 2.4],
    [exercise.goal, 1.4],
    [exercise.notes, 1.2],
  ];
  rawFields.forEach(([value, weight]) => {
    tokenizeRawExerciseSearch(value ?? '').forEach(token => weightedTokens.push({ value: token, weight }));
  });

  const index = {
    signature,
    normalizedName: normalizeExerciseSearchText(exercise.name),
    nameTokens: new Set([
      ...tokenizeRawExerciseSearch(exercise.name),
      ...tokenizeExerciseSearch(exercise.name),
    ]),
    tokens: uniqueSearchTokens(weightedTokens),
  };
  catalogIndexCache.set(exercise, index);
  return index;
};

const catalogTokenSimilarity = (queryToken: string, candidateToken: string, relaxed: boolean) => {
  if (queryToken === candidateToken) return { similarity: 1, kind: 'exact' as const };
  const shortestLength = Math.min(queryToken.length, candidateToken.length);
  if (queryToken.length >= 1 && candidateToken.startsWith(queryToken)) {
    return { similarity: 0.9, kind: 'prefix' as const };
  }
  if (shortestLength >= 3 && queryToken.startsWith(candidateToken)) {
    return { similarity: 0.82, kind: 'prefix' as const };
  }

  const distance = damerauLevenshteinDistance(queryToken, candidateToken);
  if (queryToken.length >= 3 && shortestLength >= 3 && distance === 1) {
    return { similarity: shortestLength === 3 ? 0.74 : 0.84, kind: 'fuzzy' as const };
  }
  if (shortestLength >= 5 && distance === 2) {
    return { similarity: 0.66, kind: 'fuzzy' as const };
  }
  if (relaxed && shortestLength >= 4 && distance === 2) {
    return { similarity: 0.52, kind: 'fuzzy' as const };
  }
  if (relaxed && shortestLength >= 7 && distance === 3) {
    return { similarity: 0.46, kind: 'fuzzy' as const };
  }
  return { similarity: 0, kind: 'none' as const };
};

const catalogQueryTokens = (query: string): CatalogQueryToken[] => {
  const normalizedQuery = normalizeExerciseSearchText(query);
  if (!normalizedQuery) return [];
  const rawTokens = normalizedQuery.split(' ').filter(Boolean);
  const hasActiveTrailingToken = !/\s$/u.test(query);
  return rawTokens
    // A currently typed trailing token is meaningful even when its completed
    // form is a stop word (for example Russian "по" / "под").
    .filter((raw, index) => !STOP_WORDS.has(raw) || (hasActiveTrailingToken && index === rawTokens.length - 1))
    .map(raw => ({ raw, stem: stemToken(raw) }));
};

type CatalogTokenMatch = ReturnType<typeof catalogTokenSimilarity> & { fieldWeight: number };

const bestCatalogTokenMatch = (
  queryToken: CatalogQueryToken,
  candidates: SearchToken[],
  relaxed: boolean,
  allowVeryShortPrefix = false,
): CatalogTokenMatch => {
  let best: CatalogTokenMatch = { similarity: 0, fieldWeight: 0, kind: 'none' };
  for (const candidate of candidates) {
    for (const queryValue of new Set([queryToken.raw, queryToken.stem])) {
      const match = allowVeryShortPrefix && queryValue.length === 1 && candidate.value.startsWith(queryValue)
        ? { similarity: 0.64, kind: 'prefix' as const }
        : catalogTokenSimilarity(queryValue, candidate.value, relaxed);
      const strength = match.similarity * candidate.weight;
      if (strength > best.similarity * best.fieldWeight) {
        best = { ...match, fieldWeight: candidate.weight };
      }
    }
  }
  return best;
};

const scoreCatalogExercise = (exercise: CatalogSearchableExercise, rawQuery: string, relaxed: boolean) => {
  const normalizedQuery = normalizeExerciseSearchText(rawQuery);
  const queryTokens = catalogQueryTokens(rawQuery);
  if (!normalizedQuery || queryTokens.length === 0) return 0;
  const index = buildCatalogCandidateIndex(exercise);

  const matches = queryTokens.map(queryToken => bestCatalogTokenMatch(queryToken, index.tokens, relaxed));

  const matchedCount = matches.filter(match => match.similarity > 0).length;
  const unmatchedCount = queryTokens.length - matchedCount;
  const requiredMatches = relaxed
    ? Math.max(1, Math.ceil(queryTokens.length * 0.65))
    : queryTokens.length;
  if (matchedCount < requiredMatches || unmatchedCount > 1) return 0;

  let score = matches.reduce((sum, match) => sum + match.similarity * match.fieldWeight * 10, 0);
  score -= unmatchedCount * 28;

  const exactNameTokenCount = queryTokens.filter(queryToken =>
    index.nameTokens.has(queryToken.raw) || index.nameTokens.has(queryToken.stem)
  ).length;
  score += exactNameTokenCount * 12;
  if (index.normalizedName === normalizedQuery) score += 1_000;
  else if (index.normalizedName.startsWith(normalizedQuery)) score += 500;
  else if (index.normalizedName.includes(normalizedQuery)) score += 250;
  if (matches.every(match => match.kind === 'exact')) score += 80;
  else if (matches.every(match => match.kind === 'exact' || match.kind === 'prefix')) score += 45;

  // Personal relevance is only a deterministic tie-breaker after text relevance.
  if (exercise.is_custom) score += 0.001;
  return score >= (relaxed ? 24 : 38) ? Number(score.toFixed(3)) : 0;
};

const scorePredictiveCatalogExercise = (exercise: CatalogSearchableExercise, rawQuery: string) => {
  const queryTokens = catalogQueryTokens(rawQuery);
  if (queryTokens.length < 2) return 0;

  const anchorTokens = queryTokens.slice(0, -1);
  const trailingToken = queryTokens[queryTokens.length - 1]!;
  const index = buildCatalogCandidateIndex(exercise);
  const anchorMatches = anchorTokens.map(token => bestCatalogTokenMatch(token, index.tokens, true));

  // Prediction is only allowed on top of a meaningful, already-recognized anchor.
  if (anchorMatches.some(match => match.similarity < 0.66)) return 0;

  const trailingMatch = bestCatalogTokenMatch(trailingToken, index.tokens, true, true);
  const isVeryShortTrailingToken = trailingToken.raw.length <= 2;
  if (!isVeryShortTrailingToken && trailingMatch.similarity === 0) return 0;

  const anchorScore = anchorMatches.reduce(
    (sum, match) => sum + match.similarity * match.fieldWeight * 10,
    0,
  );
  const anchorNameMatches = anchorTokens.filter(token =>
    index.nameTokens.has(token.raw) || index.nameTokens.has(token.stem)
  ).length;

  // A one-character suffix is weak evidence. Its influence grows smoothly as
  // the user types more characters and it becomes discriminating.
  const trailingConfidence = Math.min(1, trailingToken.raw.length / 5);
  const trailingBoost = trailingMatch.similarity > 0
    ? trailingMatch.similarity * trailingMatch.fieldWeight * (5 + 25 * trailingConfidence)
    : -6;
  let score = anchorScore + anchorNameMatches * 12 + trailingBoost;

  if (anchorMatches.every(match => match.kind === 'exact')) score += 20;
  if (exercise.is_custom) score += 0.001;
  return score >= 28 ? Number(score.toFixed(3)) : 0;
};


interface StructuredCatalogIndex {
  name: string;
  aliases: string[];
  nameTokens: string[];
  tokens: string[];
}
const structuredIndex = new WeakMap<object, StructuredCatalogIndex>();
function structuredIndexOf(exercise: CatalogSearchableExercise): StructuredCatalogIndex {
  const cached = structuredIndex.get(exercise);
  if (cached) return cached;
  const meta = exercise.is_custom ? null : exercise.catalog_meta;
  const name = normalizeExerciseSearchText(exercise.name);
  const aliases = (meta?.aliases ?? []).map(normalizeExerciseSearchText).filter(Boolean);
  const tokensOf = (text: string) => [...tokenizeRawExerciseSearch(text), ...tokenizeExerciseSearch(text)];
  const nameTokens = [...new Set(tokensOf(name))];
  const tokens = [...new Set([
    ...nameTokens,
    ...aliases.flatMap(tokensOf),
    ...[exercise.equipment, ...(meta?.equipmentKeys ?? []), ...(meta?.tags ?? [])].flatMap(tokensOf),
  ])];
  const index = { name, aliases, nameTokens, tokens };
  structuredIndex.set(exercise, index);
  return index;
}
function structuredScore(exercise: CatalogSearchableExercise, query: string, fuzzy: boolean): number {
  const index = structuredIndexOf(exercise);
  const q = normalizeExerciseSearchText(query);
  if (index.name === q) return 10000;
  if (index.aliases.includes(q)) return 9000 + Number(normalizeExerciseSearchText(exercise.catalog_meta?.previousName ?? '') === q);
  const parts = tokenizeRawExerciseSearch(q);
  if (!parts.length) return 0;
  // Bodyweight is not the same as an explicit request for added weight.
  if (/(?:^| )с (?:дополнительным )?весом(?:$| )/.test(q) && ![index.name,...index.aliases].some(label=>/весом|отягощен/.test(label) && !/собственным весом|без отягощен/.test(label))) return 0;
  const matches = (part: string, candidate: string) => {
    const stem = stemToken(part);
    if (candidate === part || candidate === stem) return 1;
    if (part.length >= 2 && candidate.startsWith(part)) return 0.88;
    if (stem.length >= 3 && candidate.startsWith(stem)) return 0.83;
    if (fuzzy && part.length >= 4 && Math.abs(candidate.length - part.length) <= 1
        && damerauLevenshteinDistance(part, candidate) === 1) return 0.58;
    return 0;
  };
  const quality = (tokens: string[]) => parts.map(p => Math.max(0, ...tokens.map(c => matches(p, c))));
  const nameMatch = quality(index.nameTokens);
  const allMatch = quality(index.tokens);
  if (allMatch.some(m => m === 0)) return 0;
  // No query word may silently disappear. Typo fallbacks are only used when
  // there are no exact, synonym or prefix results anywhere in the catalog.
  const sum = (values: number[]) => values.reduce((a,b) => a+b, 0);
  return (nameMatch.every(m => m === 1) ? 7000
    : allMatch.every(m => m === 1) ? 6000
    : nameMatch.every(m => m > 0) ? 4000 : 3000)
    + 100 * sum(allMatch) + 10 * sum(nameMatch);
}
function searchStructuredCatalog<T extends CatalogSearchableExercise>(exercises: T[], query: string): ExerciseSearchResult<T>[] {
  const rank = (fuzzy: boolean) => exercises
    .map(exercise => ({ exercise, relevanceScore: structuredScore(exercise, query, fuzzy) }))
    .filter(result => result.relevanceScore > 0)
    .sort((a,b) => b.relevanceScore-a.relevanceScore ||
      Number(b.exercise.is_custom) - Number(a.exercise.is_custom) ||
      a.exercise.name.localeCompare(b.exercise.name,'ru'));
  const strict = rank(false);
  return strict.length ? strict : rank(true).slice(0, 20);
}

export const searchExerciseCatalog = <T extends CatalogSearchableExercise>(
  exercises: T[],
  query: string,
): ExerciseSearchResult<T>[] => {
  exercises = exercises.filter(exercise => !exercise.is_archived && (exercise.is_custom || !exercise.catalog_meta?.hidden));
  if (!normalizeExerciseSearchText(query)) {
    return exercises
      .filter(exercise => !exercise.is_archived)
      .map(exercise => ({ exercise, relevanceScore: 0 }));
  }

  if (exercises.some(exercise => !exercise.is_custom && exercise.catalog_meta)) return searchStructuredCatalog(exercises, query);

  const rank = (relaxed: boolean, predictive: boolean) => exercises
    .filter(exercise => !exercise.is_archived)
    .map((exercise, originalIndex) => ({
      exercise,
      originalIndex,
      relevanceScore: Math.max(
        scoreCatalogExercise(exercise, query, relaxed),
        predictive ? scorePredictiveCatalogExercise(exercise, query) : 0,
      ),
    }))
    .filter(result => result.relevanceScore > 0)
    .sort((left, right) =>
      right.relevanceScore - left.relevanceScore ||
      left.exercise.name.localeCompare(right.exercise.name, 'ru') ||
      left.originalIndex - right.originalIndex
    );

  const strictResults = rank(false, true);
  return (strictResults.length > 0 ? strictResults : rank(true, true))
    .map(({ exercise, relevanceScore }) => ({ exercise, relevanceScore }));
};

export interface ExerciseSearchResult<T> {
  exercise: T;
  relevanceScore: number;
}

export const scoreExerciseSearch = (exercise: SearchableExercise, rawQuery: string) => {
  const normalizedQuery = normalizeExerciseSearchText(rawQuery);
  const queryTokens = [...new Set(tokenizeExerciseSearch(rawQuery))];
  if (!normalizedQuery || queryTokens.length === 0) return 0;

  const normalizedName = normalizeExerciseSearchText(exercise.name);
  const nameTokens = tokenizeExerciseSearch(exercise.name);
  const candidateTokens = buildCandidateTokens(exercise);
  const matches = queryTokens.map(queryToken => {
    let best = { similarity: 0, fieldWeight: 0 };
    candidateTokens.forEach(candidate => {
      const similarity = tokenSimilarity(queryToken, candidate.value);
      if (similarity * candidate.weight > best.similarity * best.fieldWeight) {
        best = { similarity, fieldWeight: candidate.weight };
      }
    });
    return { queryToken, ...best };
  });

  const matched = matches.filter(match => match.similarity >= 0.5);
  const matchedStrongly = matches.filter(match => match.similarity >= 0.75);
  const matchedNameTokens = queryTokens.filter(queryToken => nameTokens.some(nameToken => tokenSimilarity(queryToken, nameToken) >= 0.75));
  const requiredMatches = queryTokens.length === 1 ? 1 : Math.ceil(queryTokens.length * 0.55);
  if (matched.length < requiredMatches) return 0;
  if (matches.some(match => MOVEMENT_TOKENS.has(match.queryToken) && match.similarity < 0.5)) return 0;
  if (queryTokens.length > 1 && matchedStrongly.length === 1 && GENERAL_TOKENS.has(matchedStrongly[0]!.queryToken)) return 0;

  const totalQueryWeight = queryTokens.reduce((sum, token) => sum + (GENERAL_TOKENS.has(token) ? 0.8 : 1.25), 0);
  const weightedCoverage = matches.reduce((sum, match) => {
    const queryWeight = GENERAL_TOKENS.has(match.queryToken) ? 0.8 : 1.25;
    return sum + match.similarity * queryWeight;
  }, 0) / totalQueryWeight;

  let score = matches.reduce((sum, match) => sum + match.similarity * match.fieldWeight, 0);
  score += weightedCoverage * 7;
  score += matchedNameTokens.length * 2.2;
  if (normalizedName === normalizedQuery) score += 30;
  else if (normalizedName.startsWith(normalizedQuery)) score += 18;
  else if (normalizedName.includes(normalizedQuery)) score += 12;
  if (matched.length === queryTokens.length) score += 8;

  const minimumScore = queryTokens.length === 1 ? 8 : 11 + queryTokens.length;
  return score >= minimumScore ? Number(score.toFixed(3)) : 0;
};

export const searchExercises = <T extends SearchableExercise>(exercises: T[], query: string): ExerciseSearchResult<T>[] => {
  if (!normalizeExerciseSearchText(query)) {
    return exercises.map(exercise => ({ exercise, relevanceScore: 0 }));
  }

  return exercises
    .map((exercise, originalIndex) => ({
      exercise,
      originalIndex,
      relevanceScore: scoreExerciseSearch(exercise, query),
    }))
    .filter(result => result.relevanceScore > 0)
    .sort((left, right) =>
      right.relevanceScore - left.relevanceScore ||
      left.exercise.name.localeCompare(right.exercise.name, 'ru') ||
      left.originalIndex - right.originalIndex
    )
    .map(({ exercise, relevanceScore }) => ({ exercise, relevanceScore }));
};
