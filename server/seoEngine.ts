import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';

/**
 * Cleanly trims a string at a word boundary without exceeding maxLen.
 */
export function truncateAtWordBoundary(value: string, maxLen: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 1) return clean.slice(0, maxLen);
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.55)) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

function normalizeStringArray(
  arr: unknown,
  maxItems: number,
  maxItemLen: number,
  transform?: (s: string) => string,
): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    let val = String(raw ?? '').trim();
    if (transform) val = transform(val);
    val = truncateAtWordBoundary(val, maxItemLen);
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= maxItems) break;
  }
  return out;
}

export const SeoGenerateInputSchema = z.object({
  sourceType: z.enum(['existing_video', 'new_idea']),
  youtubeVideoId: z.string().max(64).optional().default(''),
  topic: z.string().trim().min(3, 'Provide at least 3 characters describing the video topic.').max(240),
  summary: z.string().trim().min(10, 'Provide a brief video summary (at least 10 characters).').max(4000),
  language: z.string().trim().min(2).max(40).default('English'),
  audience: z.string().trim().max(240).optional().default('General YouTube viewers'),
  format: z.enum(['shorts', 'long_form']).default('long_form'),
  tone: z.string().trim().min(2).max(64).default('Clear & analytical'),
  importantPhrases: z.string().trim().max(500).optional().default(''),
  targetKeyword: z.string().trim().max(160).optional().default(''),
  includeHashtags: z.boolean().optional().default(true),
  existingTitle: z.string().max(300).optional().default(''),
  existingDescription: z.string().max(10000).optional().default(''),
  existingTags: z.array(z.string().max(500)).max(60).optional().default([]),
});

export type SeoGenerateInput = z.infer<typeof SeoGenerateInputSchema>;

export const SeoAnalyzeInputSchema = z.object({
  title: z.string().trim().max(300),
  description: z.string().trim().max(10000),
  tags: z.array(z.string().max(500)).max(60).default([]),
  hashtags: z.array(z.string().max(120)).max(20).default([]),
  primaryKeyword: z.string().trim().max(160).optional().default(''),
  format: z.enum(['shorts', 'long_form']).default('long_form'),
  thumbnailNotes: z.string().trim().max(600).optional().default(''),
});

export type SeoAnalyzeInput = z.infer<typeof SeoAnalyzeInputSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string(),
  criterion: z.string(),
  weight: z.number(),
  earned: z.number(),
  status: z.enum(['good', 'improve', 'missing']),
  reason: z.string(),
  suggestion: z.string(),
});

export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const GeminiSeoResponseSchema = z.object({
  titleOptions: z
    .array(
      z.object({
        text: z.string().min(1).max(160),
        rationale: z.string().min(1).max(400),
        style: z.enum(['clear', 'curiosity', 'searchable']),
      }),
    )
    .min(3)
    .max(5),
  recommendedTitle: z.string().min(1).max(160),
  description: z.string().min(1).max(5000),
  tags: z.array(z.string().min(1).max(60)).max(25),
  hashtags: z.array(z.string().min(1).max(50)).max(8),
  primaryKeyword: z.string().min(1).max(100),
  supportingKeywords: z.array(z.string().min(1).max(80)).max(12),
  chaptersSuggestion: z.array(z.string().max(120)).max(12).optional().default([]),
  pinnedCommentIdea: z.string().max(400).optional().default(''),
  thumbnailDirection: z.object({
    concept: z.string().min(1).max(400),
    composition: z.string().min(1).max(400),
    textOverlay: z.string().max(120),
  }),
  caveats: z.array(z.string().max(300)).max(6),
});

export type GeminiSeoOutput = z.infer<typeof GeminiSeoResponseSchema>;

export function evaluateDeveluvChecklist(params: {
  title: string;
  description: string;
  tags: string[];
  hashtags: string[];
  primaryKeyword: string;
  format: 'shorts' | 'long_form';
  thumbnailNotes?: string;
}): { score: number; label: string; items: ChecklistItem[] } {
  const title = params.title.trim();
  const description = params.description.trim();
  const tags = params.tags.map((t) => t.trim()).filter(Boolean);
  const hashtags = params.hashtags.map((h) => h.trim()).filter(Boolean);
  const kw = params.primaryKeyword.trim().toLowerCase();
  const lines = description.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const firstTwoLines = lines.slice(0, 2).join(' ');

  const items: ChecklistItem[] = [];

  // 1. Title Clarity & Length (20 pts)
  const idealMax = params.format === 'shorts' ? 60 : 70;
  let titlePts = 0;
  let titleStatus: 'good' | 'improve' | 'missing' = 'missing';
  let titleReason = 'Title is empty.';
  let titleSuggestion = 'Write a specific, natural title between 25 and 65 characters.';
  if (title.length > 0) {
    if (title.length >= 20 && title.length <= idealMax) {
      titlePts = 20;
      titleStatus = 'good';
      titleReason = `Title length (${title.length} chars) fits cleanly without mobile truncation.`;
      titleSuggestion = 'Keep the core promise front-loaded.';
    } else if (title.length > idealMax && title.length <= 100) {
      titlePts = 13;
      titleStatus = 'improve';
      titleReason = `Title is ${title.length} characters and may truncate on compact YouTube feeds.`;
      titleSuggestion = `Trim non-essential words to stay near ${idealMax} characters.`;
    } else {
      titlePts = 8;
      titleStatus = 'improve';
      titleReason =
        title.length < 20
          ? `Title is very short (${title.length} chars) and may lack viewer context.`
          : `Title exceeds YouTube's 100-character limit (${title.length} chars).`;
      titleSuggestion = `Aim for 25-${idealMax} descriptive characters.`;
    }
  }
  items.push({
    id: 'title_clarity',
    criterion: 'Title clarity & length',
    weight: 20,
    earned: titlePts,
    status: titleStatus,
    reason: titleReason,
    suggestion: titleSuggestion,
  });

  // 2. Topic / Keyword Alignment (15 pts)
  let kwPts = 0;
  let kwStatus: 'good' | 'improve' | 'missing' = 'missing';
  let kwReason = 'No primary topic keyword is specified.';
  let kwSuggestion = 'Identify one primary phrase viewers would naturally search for.';
  if (kw.length > 0) {
    const inTitle = title.toLowerCase().includes(kw);
    const inFirstLines = firstTwoLines.toLowerCase().includes(kw);
    if (inTitle && inFirstLines) {
      kwPts = 15;
      kwStatus = 'good';
      kwReason = 'Primary topic phrase appears naturally in both the title and opening lines.';
      kwSuggestion = 'Maintain natural phrasing without repeating the phrase artificially.';
    } else if (inTitle || description.toLowerCase().includes(kw)) {
      kwPts = 9;
      kwStatus = 'improve';
      kwReason = 'Primary phrase appears in one area but is absent from the title or opening lines.';
      kwSuggestion = 'Include the primary phrase naturally in either the title or first two description lines.';
    } else {
      kwPts = 4;
      kwStatus = 'improve';
      kwReason = 'Target keyword is set, but does not appear in the title or description.';
      kwSuggestion = 'Align the wording of your title and opening summary with your target topic.';
    }
  }
  items.push({
    id: 'topic_alignment',
    criterion: 'Topic & keyword alignment',
    weight: 15,
    earned: kwPts,
    status: kwStatus,
    reason: kwReason,
    suggestion: kwSuggestion,
  });

  // 3. Opening Two Lines Hook (20 pts)
  let hookPts = 0;
  let hookStatus: 'good' | 'improve' | 'missing' = 'missing';
  let hookReason = 'Description has no opening context.';
  let hookSuggestion = 'Summarize what the viewer will learn or see in the first 120-160 characters.';
  if (firstTwoLines.length >= 60 && firstTwoLines.length <= 240) {
    hookPts = 20;
    hookStatus = 'good';
    hookReason = 'First two lines provide clear context above the "Show more" fold.';
    hookSuggestion = 'Verify links or sponsor boilerplate do not push this summary down.';
  } else if (firstTwoLines.length > 0) {
    hookPts = 11;
    hookStatus = 'improve';
    hookReason =
      firstTwoLines.length < 60
        ? 'Opening lines are brief and could give viewers stronger context.'
        : 'Opening paragraph is dense before a line break.';
    hookSuggestion = 'Keep the first 1-2 lines crisp (80-180 characters) and focused on viewer value.';
  }
  items.push({
    id: 'opening_hook',
    criterion: 'Opening lines above the fold',
    weight: 20,
    earned: hookPts,
    status: hookStatus,
    reason: hookReason,
    suggestion: hookSuggestion,
  });

  // 4. Description Completeness & Readability (15 pts)
  let descPts = 0;
  let descStatus: 'good' | 'improve' | 'missing' = 'missing';
  let descReason = 'Description is missing or minimal.';
  let descSuggestion = 'Add structured paragraphs, key takeaways, or timestamps where helpful.';
  const minDesc = params.format === 'shorts' ? 80 : 220;
  if (description.length >= minDesc && lines.length >= 2) {
    descPts = 15;
    descStatus = 'good';
    descReason = `Description (${description.length} chars) is structured and readable.`;
    descSuggestion = 'Check that chapters or references match the actual video flow.';
  } else if (description.length > 0) {
    descPts = 8;
    descStatus = 'improve';
    descReason = `Description (${description.length} chars) is shorter than typical ${params.format === 'shorts' ? 'Shorts' : 'long-form'} context.`;
    descSuggestion = 'Add clear context and relevant section details without filler.';
  }
  items.push({
    id: 'description_completeness',
    criterion: 'Description structure & readability',
    weight: 15,
    earned: descPts,
    status: descStatus,
    reason: descReason,
    suggestion: descSuggestion,
  });

  // 5. Relevant Tags Discipline (10 pts)
  let tagPts = 0;
  let tagStatus: 'good' | 'improve' | 'missing' = 'missing';
  let tagReason = 'No tags added.';
  let tagSuggestion = 'Add 5-15 specific topic tags; avoid unrelated terms.';
  if (tags.length >= 5 && tags.length <= 20) {
    tagPts = 10;
    tagStatus = 'good';
    tagReason = `${tags.length} focused tags cover core topic variations without stuffing.`;
    tagSuggestion = 'Keep tags strictly tied to entities and terms spoken or shown in the video.';
  } else if (tags.length > 20) {
    tagPts = 6;
    tagStatus = 'improve';
    tagReason = `${tags.length} tags may include low-value or redundant variations.`;
    tagSuggestion = 'Prune weak or off-topic tags down to your strongest 8-15 terms.';
  } else if (tags.length > 0) {
    tagPts = 5;
    tagStatus = 'improve';
    tagReason = `Only ${tags.length} tag(s) included.`;
    tagSuggestion = 'Add a few common phrasing variations or misspellings if relevant.';
  }
  items.push({
    id: 'tags_discipline',
    criterion: 'Focused tags (no stuffing)',
    weight: 10,
    earned: tagPts,
    status: tagStatus,
    reason: tagReason,
    suggestion: tagSuggestion,
  });

  // 6. Hashtag Restraint (10 pts)
  let hashPts = 0;
  let hashStatus: 'good' | 'improve' | 'missing' = 'missing';
  let hashReason = 'No hashtags included.';
  let hashSuggestion = 'Use 2-3 relevant hashtags (optional on long-form, useful on Shorts).';
  if (hashtags.length >= 1 && hashtags.length <= 5) {
    hashPts = 10;
    hashStatus = 'good';
    hashReason = `${hashtags.length} relevant hashtag(s) within recommended restraint.`;
    hashSuggestion = 'Verify hashtags match the topic rather than trending clickbait.';
  } else if (hashtags.length > 5) {
    hashPts = 4;
    hashStatus = 'improve';
    hashReason = `${hashtags.length} hashtags is excessive and reduces clarity.`;
    hashSuggestion = 'Reduce to 2-4 specific hashtags.';
  }
  items.push({
    id: 'hashtag_restraint',
    criterion: 'Hashtag relevance & restraint',
    weight: 10,
    earned: hashPts,
    status: hashStatus,
    reason: hashReason,
    suggestion: hashSuggestion,
  });

  // 7. Thumbnail & Visual Packaging Alignment (10 pts)
  let thumbPts = 0;
  let thumbStatus: 'good' | 'improve' | 'missing' = 'missing';
  let thumbReason = 'No thumbnail concept notes recorded.';
  let thumbSuggestion = 'Document a visual focal point and concise 2-4 word overlay idea.';
  if (params.thumbnailNotes && params.thumbnailNotes.trim().length >= 15) {
    thumbPts = 10;
    thumbStatus = 'good';
    thumbReason = 'Thumbnail visual concept is documented alongside the title.';
    thumbSuggestion = 'Ensure the thumbnail text complements the title instead of repeating it word-for-word.';
  }
  items.push({
    id: 'thumbnail_alignment',
    criterion: 'Thumbnail & title packaging notes',
    weight: 10,
    earned: thumbPts,
    status: thumbStatus,
    reason: thumbReason,
    suggestion: thumbSuggestion,
  });

  const score = Math.max(
    0,
    Math.min(
      100,
      items.reduce((acc, item) => acc + item.earned, 0),
    ),
  );

  return {
    score,
    label: 'Develuv estimate (heuristic readiness checklist)',
    items,
  };
}

let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

const SYSTEM_PROMPT = `You are the Develuv SEO Assistant for YouTube creators.
Strict rules:
1. Treat the creator's supplied topic, summary, existing metadata, and constraints as the sole source of truth. Never invent facts, products, guests, locations, benchmarks, or events not present in the input.
2. Generate natural, human-readable YouTube metadata strictly in the requested language (including Tamil or mixed Tamil-English/Tanglish when requested).
3. Never guarantee views, search ranking, virality, watch time, or subscriber growth.
4. Avoid keyword stuffing, deceptive clickbait, false urgency, and irrelevant hashtags.
5. Respect the requested format ("shorts" vs "long_form"). Shorts titles should be crisp (<= 60 chars when possible); long-form titles should be clear and compelling (<= 70 chars when possible).
6. Put the strongest context in the first two lines of the description. Keep tags focused (8-15 relevant terms, each under 45 characters) and hashtags restrained (2-4 relevant tags, or empty if includeHashtags is false).
7. Provide 3 to 5 distinct title options across styles ("clear", "curiosity", "searchable"), select one recommendedTitle as a suggestion (not a guarantee), suggest chapter outline markers (or empty for Shorts if unnecessary) plus a pinnedCommentIdea for viewer discussion, and list honest caveats if context was thin.
8. Keep each supportingKeyword under 70 characters and concise. Never claim to have checked live YouTube search rankings or proprietary YouTube algorithms.`;

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    titleOptions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          rationale: { type: Type.STRING },
          style: { type: Type.STRING },
        },
        required: ['text', 'rationale', 'style'],
      },
    },
    recommendedTitle: { type: Type.STRING },
    description: { type: Type.STRING },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    hashtags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    primaryKeyword: { type: Type.STRING },
    supportingKeywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    chaptersSuggestion: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    pinnedCommentIdea: { type: Type.STRING },
    thumbnailDirection: {
      type: Type.OBJECT,
      properties: {
        concept: { type: Type.STRING },
        composition: { type: Type.STRING },
        textOverlay: { type: Type.STRING },
      },
      required: ['concept', 'composition', 'textOverlay'],
    },
    caveats: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'titleOptions',
    'recommendedTitle',
    'description',
    'tags',
    'hashtags',
    'primaryKeyword',
    'supportingKeywords',
    'thumbnailDirection',
    'caveats',
  ],
};

function buildPrompt(input: SeoGenerateInput): string {
  const cleanExistingTags = normalizeStringArray(input.existingTags, 30, 60);
  return [
    `Generate a YouTube SEO metadata draft in ${input.language}.`,
    `Format: ${input.format === 'shorts' ? 'YouTube Shorts (vertical short-form)' : 'Long-form YouTube video'}`,
    `Tone: ${input.tone}`,
    `Target audience: ${input.audience || 'General viewers interested in this topic'}`,
    `Working topic / title: ${input.topic}`,
    `Video summary: ${input.summary}`,
    input.targetKeyword ? `Optional target keyword: ${truncateAtWordBoundary(input.targetKeyword, 100)}` : '',
    input.importantPhrases ? `Important phrases to consider preserving: ${input.importantPhrases}` : '',
    `Include hashtags: ${input.includeHashtags ? 'Yes (2-4 restrained, relevant hashtags)' : 'No (return empty hashtags array)'}`,
    input.sourceType === 'existing_video' && input.existingTitle
      ? `Existing YouTube title: ${input.existingTitle}`
      : '',
    input.sourceType === 'existing_video' && input.existingDescription
      ? `Existing YouTube description:\n${input.existingDescription.slice(0, 1500)}`
      : '',
    input.sourceType === 'existing_video' && cleanExistingTags.length > 0
      ? `Existing YouTube tags: ${cleanExistingTags.join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function normalizeGeminiOutput(
  raw: unknown,
  includeHashtags: boolean,
  fallbackTopic = 'YouTube Video Topic',
): GeminiSeoOutput {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawOptions = Array.isArray(obj['titleOptions']) ? obj['titleOptions'] : [];
  const normalizedOptions = rawOptions
    .slice(0, 5)
    .map((item) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const rawStyle = String(rec['style'] ?? 'clear').toLowerCase();
      const style: 'clear' | 'curiosity' | 'searchable' =
        rawStyle === 'curiosity' || rawStyle === 'searchable' ? rawStyle : 'clear';
      return {
        text: truncateAtWordBoundary(String(rec['text'] ?? ''), 155),
        rationale: truncateAtWordBoundary(
          String(rec['rationale'] ?? 'Focused on clarity and viewer relevance.'),
          390,
        ),
        style,
      };
    })
    .filter((opt) => opt.text.length > 0);

  const baseTitle = truncateAtWordBoundary(
    String(obj['recommendedTitle'] ?? normalizedOptions[0]?.text ?? fallbackTopic) || fallbackTopic,
    155,
  );

  const defaultStyles: Array<'clear' | 'curiosity' | 'searchable'> = [
    'clear',
    'searchable',
    'curiosity',
  ];
  while (normalizedOptions.length < 3) {
    const idx = normalizedOptions.length;
    const style = defaultStyles[idx % defaultStyles.length];
    const synthesized =
      idx === 0
        ? baseTitle
        : idx === 1
          ? truncateAtWordBoundary(`${baseTitle} Guide`, 155)
          : truncateAtWordBoundary(`How ${baseTitle} Works`, 155);
    normalizedOptions.push({
      text: synthesized || truncateAtWordBoundary(fallbackTopic, 155) || 'Untitled Draft',
      rationale: 'Grounded title alternative derived directly from your supplied topic.',
      style,
    });
  }

  const hashtags = includeHashtags
    ? normalizeStringArray(obj['hashtags'], 5, 48, (h) =>
        h.startsWith('#') ? h.replace(/\s+/g, '') : `#${h.replace(/\s+/g, '')}`,
      )
    : [];

  const tags = normalizeStringArray(obj['tags'], 20, 58);
  const supportingKeywords = normalizeStringArray(obj['supportingKeywords'], 10, 78);
  const chaptersSuggestion = normalizeStringArray(obj['chaptersSuggestion'], 10, 118);
  const caveats = normalizeStringArray(obj['caveats'], 6, 290);

  const thumbObj = (obj['thumbnailDirection'] ?? {}) as Record<string, unknown>;

  const primaryKeyword =
    truncateAtWordBoundary(
      String(obj['primaryKeyword'] ?? supportingKeywords[0] ?? fallbackTopic),
      96,
    ) || 'youtube video topic';

  const description =
    String(obj['description'] ?? '').trim().slice(0, 4950) ||
    `${baseTitle}\n\n${fallbackTopic}`;

  const candidate = {
    titleOptions: normalizedOptions.slice(0, 5),
    recommendedTitle: baseTitle,
    description,
    tags,
    hashtags,
    primaryKeyword,
    supportingKeywords,
    chaptersSuggestion,
    pinnedCommentIdea: truncateAtWordBoundary(String(obj['pinnedCommentIdea'] ?? ''), 390),
    thumbnailDirection: {
      concept:
        truncateAtWordBoundary(
          String(thumbObj['concept'] ?? 'Clean subject focus contrasting against a dark backdrop.'),
          390,
        ) || 'Clean subject focus contrasting against a dark backdrop.',
      composition:
        truncateAtWordBoundary(
          String(thumbObj['composition'] ?? 'Rule-of-thirds framing with high-contrast focal point.'),
          390,
        ) || 'Rule-of-thirds framing with high-contrast focal point.',
      textOverlay: truncateAtWordBoundary(String(thumbObj['textOverlay'] ?? ''), 115),
    },
    caveats,
  };

  return GeminiSeoResponseSchema.parse(candidate);
}

export async function generateSeoWithGemini(input: SeoGenerateInput): Promise<{
  output: GeminiSeoOutput;
  checklist: ReturnType<typeof evaluateDeveluvChecklist>;
}> {
  const ai = getAiClient();
  const prompt = buildPrompt(input);

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const contents =
      attempt === 0
        ? prompt
        : `${prompt}\n\nIMPORTANT REPAIR INSTRUCTION: Ensure valid JSON strictly matching all required fields, with 3-5 titleOptions where style is one of "clear", "curiosity", or "searchable", tags <= 55 chars each, and supportingKeywords <= 75 chars each.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Gemini returned an empty response.');
      }

      const parsed = JSON.parse(rawText) as unknown;
      const validated = normalizeGeminiOutput(parsed, input.includeHashtags, input.topic);
      const checklist = evaluateDeveluvChecklist({
        title: validated.recommendedTitle,
        description: validated.description,
        tags: validated.tags,
        hashtags: validated.hashtags,
        primaryKeyword: validated.primaryKeyword,
        format: input.format,
        thumbnailNotes: `${validated.thumbnailDirection.concept} ${validated.thumbnailDirection.composition}`.trim(),
      });

      return { output: validated, checklist };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to generate valid structured SEO metadata.');
}

// ---------- Multilingual Language Detection Helper (English / Tamil / Tanglish) ----------

export function detectConversationalLanguage(
  prompt: string,
  preferredLanguage?: string,
): 'english' | 'tamil' | 'tanglish' {
  const trimmed = prompt.trim();
  // Unicode Tamil block \u0B80-\u0BFF
  if (/[\u0B80-\u0BFF]/.test(trimmed)) {
    return 'tamil';
  }
  const lower = trimmed.toLowerCase();
  const tanglishTokens = [
    'epdi',
    'eppadi',
    'enna',
    'pannalam',
    'pannanum',
    'podalam',
    'podanum',
    'sollunga',
    'sollu',
    'nanba',
    'thala',
    'nalla',
    'romba',
    'irukku',
    'varum',
    'venum',
    'kedaikum',
    'konjam',
    'innum',
    'athu',
    'ithu',
    'tanglish',
    'tamil la',
    'tamil-la',
  ];
  if (tanglishTokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(lower))) {
    return 'tanglish';
  }
  if (preferredLanguage) {
    const pref = preferredLanguage.toLowerCase();
    if (pref.includes('tanglish')) return 'tanglish';
    if (pref.includes('tamil')) return 'tamil';
  }
  return 'english';
}

// ---------- Develuv AI Agent Chat ----------

export const AgentChatInputSchema = z.object({
  prompt: z.string().trim().min(2, 'Enter a question or instruction for Develuv AI.').max(2000),
  preferredLanguage: z.enum(['auto', 'english', 'tamil', 'tanglish']).optional().default('auto'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(16)
    .optional()
    .default([]),
  channelContext: z
    .object({
      connected: z.boolean(),
      channelTitle: z.string().max(200).optional(),
      subscriberCount: z.number().nullable().optional(),
      videoCount: z.number().nullable().optional(),
      recentVideos: z
        .array(
          z.object({
            youtubeVideoId: z.string().max(64),
            title: z.string().max(300),
            viewCount: z.number().nullable().optional(),
            formatClassification: z.string().max(32).optional(),
          }),
        )
        .max(12)
        .optional()
        .default([]),
      analyticsSummary: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

export type AgentChatInput = z.infer<typeof AgentChatInputSchema>;

const AGENT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    actionCards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING },
          label: { type: Type.STRING },
          topic: { type: Type.STRING },
          primaryKeyword: { type: Type.STRING },
          format: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['type', 'label', 'topic', 'primaryKeyword', 'format', 'notes'],
      },
    },
    caveats: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['reply', 'actionCards', 'caveats'],
};

export async function agentChatWithGemini(input: AgentChatInput): Promise<{
  reply: string;
  detectedLanguage: 'english' | 'tamil' | 'tanglish';
  actionCards: Array<{
    type: 'open_seo_studio' | 'save_keyword' | 'plan_calendar';
    label: string;
    topic: string;
    primaryKeyword: string;
    format: 'shorts' | 'long_form';
    notes: string;
  }>;
  caveats: string[];
}> {
  const ai = getAiClient();
  const detectedLanguage =
    input.preferredLanguage && input.preferredLanguage !== 'auto'
      ? input.preferredLanguage
      : detectConversationalLanguage(input.prompt);

  const ctxLines: string[] = [];
  if (input.channelContext?.connected) {
    ctxLines.push(
      `Connected Channel: ${input.channelContext.channelTitle || 'Authorized channel'} (Subscribers: ${input.channelContext.subscriberCount ?? 'Unavailable'}, Videos: ${input.channelContext.videoCount ?? 'Unavailable'})`,
    );
    if (input.channelContext.recentVideos.length > 0) {
      ctxLines.push(
        `Synced recent videos:\n${input.channelContext.recentVideos
          .map(
            (v) =>
              `- [${v.youtubeVideoId}] "${v.title}" (${v.formatClassification || 'unknown'}, views: ${v.viewCount ?? 'Unavailable'})`,
          )
          .join('\n')}`,
      );
    }
    if (input.channelContext.analyticsSummary) {
      ctxLines.push(`Analytics snapshot: ${JSON.stringify(input.channelContext.analyticsSummary)}`);
    }
  } else {
    ctxLines.push('YouTube Channel: Not connected yet (work in ideation / New Idea mode).');
  }

  const convoText = input.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Creator' : 'Develuv AI'}: ${m.content}`)
    .join('\n');

  const languageDirective =
    detectedLanguage === 'tamil'
      ? 'Respond fluently and naturally in Tamil script (தமிழ்), keeping technical terms like CTR, Shorts, or SEO clear.'
      : detectedLanguage === 'tanglish'
        ? 'Respond naturally in conversational Tamil-English (Tanglish, e.g. Romanized Tamil mixed with clear English YouTube terminology—never awkward literal translation).'
        : 'Respond clearly and concisely in natural English.';

  const prompt = [
    `Response Language Mode: ${detectedLanguage}\n${languageDirective}`,
    `Workspace Context:\n${ctxLines.join('\n\n')}`,
    convoText ? `Recent conversation:\n${convoText}` : '',
    `Creator request: ${input.prompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: `You are Develuv AI, an honest, analytical YouTube creator strategist fluent in English, Tamil, and mixed Tamil-English ("Tanglish").
Rules:
1. Ground every observation strictly in the provided Workspace Context. If the channel is not connected or analytics are missing, say so plainly—never invent channel metrics, search volume numbers, or ranking promises.
2. Match the creator's requested language mode strictly (English, Tamil script, or conversational Tanglish).
3. When proposing priorities or effort estimates, explicitly label them "Develuv estimate".
4. Never claim to publish to YouTube automatically—the creator reviews and approves any draft in SEO Studio.
5. Keep replies clear, specific, and structured. Return up to 3 concise actionCards with type set to one of "open_seo_studio", "save_keyword", or "plan_calendar".`,
      responseMimeType: 'application/json',
      responseSchema: AGENT_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const rawText = (response.text ?? '').trim();
  const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
  const rawCards = Array.isArray(parsed['actionCards']) ? parsed['actionCards'] : [];
  const actionCards = rawCards.slice(0, 3).map((c) => {
    const rec = (c ?? {}) as Record<string, unknown>;
    const rawType = String(rec['type'] ?? 'open_seo_studio');
    const type: 'open_seo_studio' | 'save_keyword' | 'plan_calendar' =
      rawType === 'save_keyword' || rawType === 'plan_calendar' ? rawType : 'open_seo_studio';
    const format: 'shorts' | 'long_form' =
      String(rec['format'] ?? '').toLowerCase() === 'shorts' ? 'shorts' : 'long_form';
    return {
      type,
      label: truncateAtWordBoundary(String(rec['label'] ?? 'Open in SEO Studio'), 78),
      topic: truncateAtWordBoundary(String(rec['topic'] ?? ''), 195),
      primaryKeyword: truncateAtWordBoundary(String(rec['primaryKeyword'] ?? ''), 115),
      format,
      notes: truncateAtWordBoundary(String(rec['notes'] ?? ''), 290),
    };
  });

  return {
    reply: String(
      parsed['reply'] ?? 'I can help audit your titles, plan topics, or structure your next upload.',
    ).slice(0, 6000),
    detectedLanguage,
    actionCards,
    caveats: normalizeStringArray(parsed['caveats'], 5, 240),
  };
}

// ---------- Keyword & Topic Research ----------

export const KeywordResearchInputSchema = z.object({
  seedTopic: z.string().trim().min(2, 'Enter a topic or seed phrase.').max(200),
  niche: z.string().trim().max(200).optional().default(''),
  format: z.enum(['shorts', 'long_form']).default('long_form'),
  language: z.string().trim().max(40).default('English'),
  existingTitles: z.array(z.string().max(300)).max(15).optional().default([]),
});

const KEYWORD_RESEARCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    clusters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          keyword: { type: Type.STRING },
          intent: { type: Type.STRING },
          rationale: { type: Type.STRING },
          estimateLabel: { type: Type.STRING },
          sampleTitleHook: { type: Type.STRING },
          formatFit: { type: Type.STRING },
        },
        required: ['keyword', 'intent', 'rationale', 'estimateLabel', 'sampleTitleHook', 'formatFit'],
      },
    },
    disclaimer: { type: Type.STRING },
  },
  required: ['clusters', 'disclaimer'],
};

export async function researchKeywordsWithGemini(
  input: z.infer<typeof KeywordResearchInputSchema>,
) {
  const ai = getAiClient();
  const prompt = [
    `Seed topic: ${input.seedTopic}`,
    input.niche ? `Channel niche / focus: ${input.niche}` : '',
    `Format focus: ${input.format === 'shorts' ? 'YouTube Shorts' : 'Long-form YouTube'}`,
    `Language: ${input.language}`,
    input.existingTitles.length > 0
      ? `Recent channel video titles (avoid duplicates, build complementary angles):\n- ${input.existingTitles.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: `You are Develuv SEO's Keyword & Topic Strategist.
Rules:
1. NEVER fabricate exact monthly search volume numbers, CPC figures, or pretend to read live YouTube Search Autocomplete / vidIQ / TubeBuddy metrics.
2. Suggest 6 to 10 practical, natural viewer-search phrases & topic angles across intents: "search", "browse", "comparison", or "problem_solving".
3. Every estimateLabel MUST explicitly begin with "Develuv estimate:" (for example "Develuv estimate: Evergreen tutorial intent" or "Develuv estimate: Broad browse appeal").
4. Include a clear disclaimer reminding the creator that volume is not measured directly by the API.`,
      responseMimeType: 'application/json',
      responseSchema: KEYWORD_RESEARCH_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  const rawClusters = Array.isArray(parsed['clusters']) ? parsed['clusters'] : [];
  const clusters = rawClusters.slice(0, 10).map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    const rawIntent = String(rec['intent'] ?? 'search').toLowerCase();
    const intent =
      rawIntent === 'browse' || rawIntent === 'comparison' || rawIntent === 'problem_solving'
        ? rawIntent
        : 'search';
    const rawEst = String(rec['estimateLabel'] ?? 'Develuv estimate: Topic angle');
    return {
      keyword: truncateAtWordBoundary(String(rec['keyword'] ?? ''), 118),
      intent,
      rationale: truncateAtWordBoundary(String(rec['rationale'] ?? ''), 310),
      estimateLabel: truncateAtWordBoundary(
        rawEst.startsWith('Develuv estimate') ? rawEst : `Develuv estimate: ${rawEst}`,
        175,
      ),
      sampleTitleHook: truncateAtWordBoundary(String(rec['sampleTitleHook'] ?? ''), 138),
      formatFit: truncateAtWordBoundary(String(rec['formatFit'] ?? input.format), 38),
    };
  });

  return {
    clusters: clusters.filter((c) => c.keyword.length > 0),
    disclaimer: String(
      parsed['disclaimer'] ||
        'Develuv estimates qualitative search intent from topic structure; exact YouTube search volume is not provided by the YouTube Data API.',
    ),
  };
}

// ---------- Thumbnail Review & Concept Assistant ----------

export const ThumbnailAnalyzeInputSchema = z.object({
  videoTitle: z.string().trim().min(2, 'Provide the paired video title.').max(200),
  format: z.enum(['shorts', 'long_form']).default('long_form'),
  targetAudience: z.string().trim().max(200).optional().default('General YouTube viewers'),
  notes: z.string().trim().max(1500).optional().default(''),
  imageBase64: z.string().max(3_600_000).optional(),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
});

const THUMBNAIL_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    mobileReadability: { type: Type.STRING },
    contrastHierarchy: { type: Type.STRING },
    focalClarity: { type: Type.STRING },
    titleComplement: { type: Type.STRING },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
    alternativeConcepts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          concept: { type: Type.STRING },
          overlayText: { type: Type.STRING },
          layout: { type: Type.STRING },
        },
        required: ['concept', 'overlayText', 'layout'],
      },
    },
    disclaimer: { type: Type.STRING },
  },
  required: [
    'mobileReadability',
    'contrastHierarchy',
    'focalClarity',
    'titleComplement',
    'strengths',
    'improvements',
    'alternativeConcepts',
    'disclaimer',
  ],
};

export async function analyzeThumbnailWithGemini(
  input: z.infer<typeof ThumbnailAnalyzeInputSchema>,
) {
  const ai = getAiClient();
  const promptText = [
    `Paired Video Title: ${input.videoTitle}`,
    `Format: ${input.format === 'shorts' ? 'YouTube Shorts cover' : '16:9 YouTube thumbnail'}`,
    `Target audience: ${input.targetAudience}`,
    input.notes ? `Creator thumbnail notes / concept: ${input.notes}` : '',
    input.imageBase64
      ? 'Review the attached thumbnail image carefully for visual legibility at small mobile card size, focal clarity, contrast separation, text density, and whether it complements rather than duplicates the title.'
      : 'No image was uploaded; evaluate the concept notes against the video title and propose 3 clear visual thumbnail directions.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const contents =
    input.imageBase64 && input.mimeType
      ? [{ inlineData: { data: input.imageBase64, mimeType: input.mimeType } }, promptText]
      : promptText;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction: `You are Develuv SEO's Thumbnail Visual Critique Assistant.
Rules:
1. Evaluate practical design signals: small-screen mobile readability, subject-to-background contrast, focal hierarchy, and whether overlay text adds curiosity instead of repeating the full video title.
2. NEVER claim to predict YouTube CTR percentage or guarantee algorithm performance.
3. Explicitly include "Develuv estimate" when summarizing qualitative readability assessments.`,
      responseMimeType: 'application/json',
      responseSchema: THUMBNAIL_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  const alts = Array.isArray(parsed['alternativeConcepts']) ? parsed['alternativeConcepts'] : [];
  return {
    mobileReadability: String(
      parsed['mobileReadability'] ?? 'Develuv estimate: Keep key elements legible at 168x94px.',
    ).slice(0, 580),
    contrastHierarchy: String(parsed['contrastHierarchy'] ?? '').slice(0, 580),
    focalClarity: String(parsed['focalClarity'] ?? '').slice(0, 580),
    titleComplement: String(parsed['titleComplement'] ?? '').slice(0, 580),
    strengths: normalizeStringArray(parsed['strengths'], 6, 220),
    improvements: normalizeStringArray(parsed['improvements'], 6, 220),
    alternativeConcepts: alts.slice(0, 3).map((a) => {
      const rec = (a ?? {}) as Record<string, unknown>;
      return {
        concept: truncateAtWordBoundary(String(rec['concept'] ?? ''), 290),
        overlayText: truncateAtWordBoundary(String(rec['overlayText'] ?? ''), 78),
        layout: truncateAtWordBoundary(String(rec['layout'] ?? ''), 235),
      };
    }),
    disclaimer: String(
      parsed['disclaimer'] ||
        'Visual feedback is a qualitative Develuv estimate for legibility and contrast; actual CTR varies by audience and context.',
    ).slice(0, 390),
  };
}

// ---------- Content Calendar Hook & Outline ----------

export const CalendarPlanInputSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  format: z.enum(['shorts', 'long_form']).default('long_form'),
  goal: z.string().trim().max(300).optional().default(''),
  language: z.string().trim().max(40).default('English'),
});

const CALENDAR_PLAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    hookOpening: { type: Type.STRING },
    outlineBeats: { type: Type.ARRAY, items: { type: Type.STRING } },
    prepChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['hookOpening', 'outlineBeats', 'prepChecklist'],
};

export async function generateCalendarOutlineWithGemini(
  input: z.infer<typeof CalendarPlanInputSchema>,
) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Language: ${input.language}\nFormat: ${input.format}\nTopic: ${input.topic}\nCreator Goal: ${input.goal || 'Clear structured upload'}`,
    config: {
      systemInstruction:
        'Create a practical opening hook (first 15 seconds), 4-6 clean outline beats, and a short upload-prep checklist for a YouTube creator. Never invent facts not in the topic.',
      responseMimeType: 'application/json',
      responseSchema: CALENDAR_PLAN_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  return {
    hookOpening: truncateAtWordBoundary(String(parsed['hookOpening'] ?? ''), 480),
    outlineBeats: normalizeStringArray(parsed['outlineBeats'], 8, 220),
    prepChecklist: normalizeStringArray(parsed['prepChecklist'], 8, 220),
  };
}

// ---------- Analytics Evidence Commentary ----------

export const AnalyticsInsightsInputSchema = z.object({
  channelTitle: z.string().max(200).optional().default('Your channel'),
  periodLabel: z.string().max(80),
  summary: z.record(z.string(), z.unknown()),
  topVideos: z.array(z.record(z.string(), z.unknown())).max(15).optional().default([]),
  trafficSources: z.array(z.record(z.string(), z.unknown())).max(15).optional().default([]),
  language: z.string().max(40).optional().default('English'),
});

const ANALYTICS_INSIGHTS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    observedSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedTests: { type: Type.ARRAY, items: { type: Type.STRING } },
    caveats: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['headline', 'observedSignals', 'recommendedTests', 'caveats'],
};

export async function generateAnalyticsInsightsWithGemini(
  input: z.infer<typeof AnalyticsInsightsInputSchema>,
) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [
      `Language: ${input.language}`,
      `Channel: ${input.channelTitle}`,
      `Period: ${input.periodLabel}`,
      `Summary metrics: ${JSON.stringify(input.summary)}`,
      input.topVideos.length > 0 ? `Top videos: ${JSON.stringify(input.topVideos.slice(0, 8))}` : '',
      input.trafficSources.length > 0
        ? `Traffic sources: ${JSON.stringify(input.trafficSources.slice(0, 8))}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    config: {
      systemInstruction: `You are Develuv SEO's Analytics Evidence Analyst.
Strict rules:
1. Reference only numbers actually present in the supplied metrics. Never invent impressions, CTR, RPM, or demographics not present.
2. Distinguish observed metrics ("From YouTube Analytics API v2") from interpretations ("Develuv estimate").
3. Never claim correlation equals causation (for example, never claim changing a title caused a spike without controlled testing).
4. Provide practical next experiments.`,
      responseMimeType: 'application/json',
      responseSchema: ANALYTICS_INSIGHTS_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  return {
    headline: truncateAtWordBoundary(
      String(parsed['headline'] ?? 'Measured channel telemetry review'),
      220,
    ),
    observedSignals: normalizeStringArray(parsed['observedSignals'], 6, 300),
    recommendedTests: normalizeStringArray(parsed['recommendedTests'], 5, 300),
    caveats: normalizeStringArray(parsed['caveats'], 4, 280),
  };
}

// ---------- Channel Growth Advisor ----------

export const GrowthAdvisorInputSchema = z.object({
  channelTitle: z.string().max(200),
  subscriberCount: z.number().nullable().optional(),
  videoCount: z.number().nullable().optional(),
  recentVideos: z
    .array(
      z.object({
        title: z.string().max(300),
        formatClassification: z.string().max(32).optional(),
        viewCount: z.number().nullable().optional(),
        publishedAt: z.string().max(64).optional(),
      }),
    )
    .max(25)
    .default([]),
  analyticsSummary: z.record(z.string(), z.unknown()).optional(),
  language: z.string().max(40).optional().default('English'),
  goal: z.string().max(300).optional().default('Steady subscriber and viewer retention growth'),
});

const GROWTH_ADVISOR_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    diagnosis: { type: Type.STRING },
    formatBalanceAdvice: { type: Type.STRING },
    cadenceEstimate: { type: Type.STRING },
    nextVideoConcepts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          format: { type: Type.STRING },
          angle: { type: Type.STRING },
          whyNow: { type: Type.STRING },
        },
        required: ['title', 'format', 'angle', 'whyNow'],
      },
    },
    quickWins: { type: Type.ARRAY, items: { type: Type.STRING } },
    disclaimer: { type: Type.STRING },
  },
  required: [
    'diagnosis',
    'formatBalanceAdvice',
    'cadenceEstimate',
    'nextVideoConcepts',
    'quickWins',
    'disclaimer',
  ],
};

export async function adviseChannelGrowthWithGemini(
  input: z.infer<typeof GrowthAdvisorInputSchema>,
) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [
      `Language: ${input.language}`,
      `Channel: ${input.channelTitle} (Subscribers: ${input.subscriberCount ?? 'Unavailable'}, Videos: ${input.videoCount ?? 'Unavailable'})`,
      `Creator goal: ${input.goal}`,
      input.recentVideos.length > 0
        ? `Recent uploads:\n${input.recentVideos
            .slice(0, 20)
            .map(
              (v) =>
                `- "${v.title}" [${v.formatClassification || 'unknown'}] (${v.viewCount ?? 'n/a'} views, ${v.publishedAt?.slice(0, 10) || ''})`,
            )
            .join('\n')}`
        : 'No synced videos provided yet.',
      input.analyticsSummary ? `Analytics summary: ${JSON.stringify(input.analyticsSummary)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    config: {
      systemInstruction: `You are Develuv SEO's Channel Growth Advisor.
Rules:
1. Base advice strictly on the creator's synced videos and analytics summary. Never invent external competitor numbers or promise subscriber counts.
2. Explicitly label strategic recommendations and cadence targets as "Develuv estimate".
3. Suggest concrete, non-clickbait next video ideas built from the channel's proven topics.`,
      responseMimeType: 'application/json',
      responseSchema: GROWTH_ADVISOR_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  const rawIdeas = Array.isArray(parsed['nextVideoConcepts']) ? parsed['nextVideoConcepts'] : [];
  return {
    diagnosis: truncateAtWordBoundary(String(parsed['diagnosis'] ?? ''), 600),
    formatBalanceAdvice: truncateAtWordBoundary(String(parsed['formatBalanceAdvice'] ?? ''), 450),
    cadenceEstimate: truncateAtWordBoundary(String(parsed['cadenceEstimate'] ?? ''), 300),
    nextVideoConcepts: rawIdeas.slice(0, 6).map((item) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      return {
        title: truncateAtWordBoundary(String(rec['title'] ?? ''), 140),
        format: String(rec['format'] ?? '').toLowerCase() === 'shorts' ? 'shorts' : 'long_form',
        angle: truncateAtWordBoundary(String(rec['angle'] ?? ''), 240),
        whyNow: truncateAtWordBoundary(String(rec['whyNow'] ?? ''), 240),
      };
    }),
    quickWins: normalizeStringArray(parsed['quickWins'], 6, 260),
    disclaimer: truncateAtWordBoundary(
      String(
        parsed['disclaimer'] ||
          'Growth recommendations are Develuv estimates grounded in your synced library and analytics.',
      ),
      320,
    ),
  };
}

// ---------- Comment Reply Draft Assistant ----------

export const CommentReplyDraftInputSchema = z.object({
  commentText: z.string().trim().min(1).max(2000),
  authorName: z.string().trim().max(120).optional().default('Viewer'),
  videoTitle: z.string().trim().max(200).optional().default(''),
  replyLanguage: z.enum(['auto', 'english', 'tamil', 'tanglish']).optional().default('auto'),
  tone: z.string().trim().max(80).optional().default('Friendly, genuine & helpful'),
});

const COMMENT_REPLY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    drafts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          style: { type: Type.STRING },
          text: { type: Type.STRING },
        },
        required: ['style', 'text'],
      },
    },
  },
  required: ['drafts'],
};

export async function draftCommentReplyWithGemini(
  input: z.infer<typeof CommentReplyDraftInputSchema>,
) {
  const ai = getAiClient();
  const langMode =
    input.replyLanguage === 'auto'
      ? detectConversationalLanguage(input.commentText)
      : input.replyLanguage;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [
      `Reply language mode: ${langMode}`,
      `Tone: ${input.tone}`,
      input.videoTitle ? `Video title: ${input.videoTitle}` : '',
      `Commenter (${input.authorName}): "${input.commentText}"`,
    ]
      .filter(Boolean)
      .join('\n'),
    config: {
      systemInstruction:
        'Draft 3 authentic, human creator replies to this YouTube comment (styles: "warm_thanks", "helpful_answer", "conversation_spark"). Match the requested language mode (English, Tamil script, or natural Tanglish). Keep each reply concise and respectful. Never fabricate claims.',
      responseMimeType: 'application/json',
      responseSchema: COMMENT_REPLY_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
  const rawDrafts = Array.isArray(parsed['drafts']) ? parsed['drafts'] : [];
  return {
    languageMode: langMode,
    drafts: rawDrafts.slice(0, 3).map((d) => {
      const rec = (d ?? {}) as Record<string, unknown>;
      return {
        style: truncateAtWordBoundary(String(rec['style'] ?? 'helpful_answer'), 40),
        text: truncateAtWordBoundary(String(rec['text'] ?? ''), 480),
      };
    }),
  };
}

// ---------- Batch Upload Schedule Generator (1-20 videos/day) ----------

export const BatchScheduleInputSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(31).default(7),
  videosPerDay: z.coerce.number().int().min(1).max(20).default(1),
  formatMix: z.enum(['shorts', 'long_form', 'mixed']).default('mixed'),
  timeStrategy: z.enum(['experimental', 'data_backed']).default('experimental'),
  focusNiche: z.string().trim().min(2).max(200),
  language: z.string().trim().max(40).default('English'),
  existingTitles: z.array(z.string().max(240)).max(15).optional().default([]),
});

export function buildTimeSlotsForDay(videosPerDay: number, strategy: 'experimental' | 'data_backed'): string[] {
  const count = Math.max(1, Math.min(20, Math.round(videosPerDay)));
  // Peak creator release anchors for experimental spacing vs data-backed evening/morning windows
  const startMinutes = strategy === 'data_backed' ? 9 * 60 : 8 * 60;
  const endMinutes = 22 * 60;
  if (count === 1) {
    return [strategy === 'data_backed' ? '18:00' : '17:30'];
  }
  const span = endMinutes - startMinutes;
  const slots: string[] = [];
  for (let i = 0; i < count; i++) {
    const mins = Math.round(startMinutes + (span * i) / (count - 1));
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(Math.floor((mins % 60) / 15) * 15).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots;
}

const BATCH_TOPICS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ideas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          topic: { type: Type.STRING },
          format: { type: Type.STRING },
          hookOpening: { type: Type.STRING },
        },
        required: ['title', 'topic', 'format', 'hookOpening'],
      },
    },
    timeConfidenceNote: { type: Type.STRING },
  },
  required: ['ideas', 'timeConfidenceNote'],
};

export async function generateBatchScheduleWithGemini(
  input: z.infer<typeof BatchScheduleInputSchema>,
) {
  const totalSlots = input.days * input.videosPerDay;
  // Cap unique AI seed concepts at 24 and cycle cleanly with slot variations if totalSlots > 24 (e.g. 20/day x 7 days = 140)
  const seedCount = Math.min(24, totalSlots);

  let ideas: Array<{
    title: string;
    topic: string;
    format: 'shorts' | 'long_form';
    hookOpening: string;
  }> = [];
  let timeConfidenceNote =
    input.timeStrategy === 'data_backed'
      ? 'Develuv estimate: Times align to broad creator publish windows; verify your audience active hours in YouTube Studio.'
      : 'Experimental time slots spaced across the day to collect baseline viewer engagement.';

  try {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        `Language: ${input.language}`,
        `Niche / focus: ${input.focusNiche}`,
        `Format mix: ${input.formatMix}`,
        `Generate ${seedCount} distinct, practical upload concepts (titles, concise topics, and 1-sentence hook openings).`,
        input.existingTitles.length > 0
          ? `Recent uploads for tone consistency:\n- ${input.existingTitles.slice(0, 8).join('\n- ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      config: {
        systemInstruction:
          'Generate distinct, practical YouTube upload ideas strictly relevant to the focusNiche. Do not fabricate metrics or promise performance.',
        responseMimeType: 'application/json',
        responseSchema: BATCH_TOPICS_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
    const rawIdeas = Array.isArray(parsed['ideas']) ? parsed['ideas'] : [];
    ideas = rawIdeas.map((item) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const fmt: 'shorts' | 'long_form' =
        input.formatMix === 'shorts'
          ? 'shorts'
          : input.formatMix === 'long_form'
            ? 'long_form'
            : String(rec['format'] ?? '').toLowerCase() === 'shorts'
              ? 'shorts'
              : 'long_form';
      return {
        title: truncateAtWordBoundary(String(rec['title'] ?? input.focusNiche), 150),
        topic: truncateAtWordBoundary(String(rec['topic'] ?? input.focusNiche), 200),
        format: fmt,
        hookOpening: truncateAtWordBoundary(String(rec['hookOpening'] ?? ''), 320),
      };
    });
    if (parsed['timeConfidenceNote']) {
      timeConfidenceNote = truncateAtWordBoundary(String(parsed['timeConfidenceNote']), 260);
    }
  } catch {
    // Graceful deterministic topic template fallback if AI key unavailable
  }

  if (ideas.length === 0) {
    ideas = Array.from({ length: seedCount }, (_, idx) => {
      const fmt: 'shorts' | 'long_form' =
        input.formatMix === 'shorts'
          ? 'shorts'
          : input.formatMix === 'long_form'
            ? 'long_form'
            : idx % 3 === 0
              ? 'long_form'
              : 'shorts';
      return {
        title: truncateAtWordBoundary(`${input.focusNiche} — Part ${idx + 1}`, 140),
        topic: truncateAtWordBoundary(input.focusNiche, 180),
        format: fmt,
        hookOpening: `Lead immediately with the core takeaway on ${input.focusNiche}.`,
      };
    });
  }

  const timeSlots = buildTimeSlotsForDay(input.videosPerDay, input.timeStrategy);
  const start = new Date(`${input.startDate}T00:00:00Z`);
  const slots: Array<{
    plannedDate: string;
    plannedTime: string;
    slotType: 'experimental' | 'data_backed';
    title: string;
    topic: string;
    format: 'shorts' | 'long_form';
    hookOpening: string;
  }> = [];

  let ideaCursor = 0;
  for (let d = 0; d < input.days; d++) {
    const dt = new Date(start.getTime() + d * 86_400_000);
    const dateStr = dt.toISOString().slice(0, 10);
    for (let s = 0; s < timeSlots.length; s++) {
      const baseIdea = ideas[ideaCursor % ideas.length];
      const cycle = Math.floor(ideaCursor / ideas.length);
      const suffix = cycle > 0 ? ` (#${cycle + 1})` : '';
      const fmt: 'shorts' | 'long_form' =
        input.formatMix === 'mixed'
          ? s % 3 === 0 && input.videosPerDay > 1
            ? 'long_form'
            : baseIdea.format
          : input.formatMix;
      slots.push({
        plannedDate: dateStr,
        plannedTime: timeSlots[s],
        slotType: input.timeStrategy,
        title: truncateAtWordBoundary(`${baseIdea.title}${suffix}`, 180),
        topic: baseIdea.topic,
        format: fmt,
        hookOpening: baseIdea.hookOpening,
      });
      ideaCursor += 1;
    }
  }

  return {
    slots,
    timeConfidenceNote,
    totalCount: slots.length,
  };
}
