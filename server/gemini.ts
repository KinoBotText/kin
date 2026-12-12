import { GoogleGenAI, Type } from '@google/genai';

export interface GeminiFrameAnalysis {
  isUncertain: boolean;
  reasoningSummary: string;
  candidates: {
    titleRu: string;
    originalTitle: string;
    year: string;
    confidence: number;
    clue: string;
  }[];
}

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY не настроен на сервере. Добавьте ключ в Settings → Secrets.');
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

export async function analyzeMovieFrame(
  imageBase64: string,
  mimeType: string
): Promise<GeminiFrameAnalysis> {
  const ai = getAiClient();

  const prompt = [
    'Ты — киновед и эксперт по визуальному распознаванию фильмов и сериалов.',
    'Проанализируй прикреплённый кадр (скриншот) и определи, из какого он фильма.',
    'Правила:',
    '1) Верни до 3 наиболее вероятных вариантов, отсортированных по убыванию уверенности (confidence от 0 до 100).',
    '2) Будь максимально честным: если кадр размыт, слишком тёмный, не содержит узнаваемых актёров/декораций/сцен, или это вообще не кадр из фильма (например, мем, обычный пейзаж, абстракция) — обязательно укажи isUncertain: true и поставь низкую уверенность (ниже 55), честно объяснив в reasoningSummary, почему точно определить фильм невозможно.',
    '3) Указывай русское прокатное название (titleRu), оригинальное название (originalTitle) и год выхода (year).',
    '4) В поле clue кратко опиши, какие детали кадра указывают на этот вариант (актёр, костюм, цветокоррекция, локация).',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: prompt,
        },
      ],
    },
    config: {
      systemInstruction:
        'Отвечай строго на русском языке в структурированном JSON. Никогда не выдумывай высокую уверенность, если кадр неоднозначен.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isUncertain: {
            type: Type.BOOLEAN,
            description: 'true, если кадр распознан неточно или не является узнаваемым кадром из кино.',
          },
          reasoningSummary: {
            type: Type.STRING,
            description: 'Краткий разбор того, что видно на кадре, и честная оценка сложности распознавания.',
          },
          candidates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                titleRu: { type: Type.STRING },
                originalTitle: { type: Type.STRING },
                year: { type: Type.STRING },
                confidence: { type: Type.INTEGER },
                clue: { type: Type.STRING },
              },
              required: ['titleRu', 'originalTitle', 'year', 'confidence', 'clue'],
            },
          },
        },
        required: ['isUncertain', 'reasoningSummary', 'candidates'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as GeminiFrameAnalysis;
  const candidates = (parsed.candidates ?? []).slice(0, 3).map((c) => ({
    titleRu: String(c.titleRu || '').trim(),
    originalTitle: String(c.originalTitle || '').trim(),
    year: String(c.year || '').trim(),
    confidence: Math.max(0, Math.min(100, Number(c.confidence) || 0)),
    clue: String(c.clue || '').trim(),
  }));

  const maxConfidence = candidates.reduce((acc, c) => Math.max(acc, c.confidence), 0);
  const isUncertain = Boolean(parsed.isUncertain) || candidates.length === 0 || maxConfidence < 55;

  return {
    isUncertain,
    reasoningSummary:
      parsed.reasoningSummary ||
      (isUncertain
        ? 'Не удалось с достаточной уверенностью определить фильм по этому кадру.'
        : 'Кадр проанализирован и сопоставлен с базой фильмов.'),
    candidates,
  };
}
