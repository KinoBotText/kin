import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Film,
  ImagePlus,
  Loader2,
  ScanSearch,
  Trash2,
} from 'lucide-react';
import type { AdBanner, FrameIdentifyResponse } from '../types/cinema';
import { useWatchlist } from '../hooks/useWatchlist';
import { AdSlot } from '../components/AdSlot';
import { usePageSeo } from '../utils/seo';

function confidenceLabel(confidence: number): string {
  if (confidence >= 78) return 'Высокая уверенность';
  if (confidence >= 55) return 'Средняя уверенность';
  return 'Низкая уверенность';
}

async function prepareImagePayload(file: File): Promise<{ base64: string; mimeType: string }> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  const targetMime = allowed.includes(file.type) ? file.type : 'image/jpeg';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл изображения.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Файл не является корректным изображением.'));
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Не удалось обработать изображение.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = targetMime === 'image/png' && file.size < 1.5 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outMime, 0.88);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mimeType: outMime });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function FrameFinderPage() {
  usePageSeo({
    title: 'Найти фильм по кадру — распознавание по скриншоту | КиноКод',
    description:
      'Загрузите скриншот или кадр из фильма: ИИ проанализирует сцену, проверит совпадения по базе TMDB и предложит до 3 вариантов с оценкой уверенности.',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [base64Data, setBase64Data] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FrameIdentifyResponse | null>(null);
  const [dragging, setDragging] = useState(false);
  const [frameAd, setFrameAd] = useState<AdBanner | null>(null);

  const { isSaved, toggleItem } = useWatchlist();

  useEffect(() => {
    fetch('/api/site-meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ads?: AdBanner[] } | null) => {
        const picked =
          data?.ads?.find((a) => a.placement === 'below_search') ??
          data?.ads?.[0] ??
          null;
        setFrameAd(picked);
      })
      .catch(() => {});
  }, []);

  const handleFile = async (file: File) => {
    setError(null);
    setResult(null);
    if (!file.type.startsWith('image/')) {
      setError('Пожалуйста, выберите файл изображения (JPEG, PNG или WebP).');
      return;
    }

    try {
      const { base64, mimeType: outMime } = await prepareImagePayload(file);
      setBase64Data(base64);
      setMimeType(outMime);
      setPreviewUrl(`data:${outMime};base64,${base64}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подготовки кадра.');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            void handleFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleAnalyze = async () => {
    if (!base64Data) return;
    setAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/identify-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Data, mimeType }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Не удалось проанализировать кадр.');
      }
      setResult(payload as FrameIdentifyResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка при обращении к серверу.');
    } finally {
      setAnalyzing(false);
    }
  };

  const clearSelection = () => {
    setPreviewUrl(null);
    setBase64Data(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2.5">
        <p className="text-xs font-medium tracking-widest text-[#70BE9F] uppercase">
          Поиск по скриншоту
        </p>
        <h1 className="font-display text-3xl font-semibold text-[#F4F7F5] sm:text-5xl">
          Найти фильм по кадру
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#9AA7A1] sm:text-base">
          Загрузите кадр или вставьте скриншот из буфера обмена. Мы проанализируем изображение и сверим до 3 наиболее вероятных совпадений с базой TMDB.
        </p>
      </header>

      {/* Upload Dropzone */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleInputChange}
          className="hidden"
          aria-label="Загрузить кадр из фильма"
        />

        {!previewUrl ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center transition-colors ${
              dragging
                ? 'border-[#22966C] bg-[#132920]'
                : 'border-white/[0.16] bg-[#0C110F] hover:border-[#22966C]/70 hover:bg-[#101B17]'
            }`}
          >
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1B7A58]/40 bg-[#12261F] text-[#59C49B]">
              <ImagePlus className="h-6 w-6" />
            </div>
            <p className="text-base font-medium text-[#F1F5F3]">
              Выберите скриншот или перетащите его сюда
            </p>
            <p className="mt-1.5 text-xs text-[#83928C]">
              JPEG, PNG или WebP · Можно вставить изображение из буфера (Ctrl+V)
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090C0B]">
              <img
                src={previewUrl}
                alt="Загруженный кадр для распознавания"
                className="mx-auto max-h-[380px] w-full object-contain"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={clearSelection}
                disabled={analyzing}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#131A17] px-4 py-2.5 text-sm font-medium text-[#C5D0CB] hover:bg-[#192320] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Выбрать другой кадр</span>
              </button>

              <button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1B7A58] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#22966C] disabled:opacity-60"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Анализируем кадр и сверяем с TMDB...</span>
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" />
                    <span>Определить фильм</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-900/50 bg-red-950/30 p-4 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Results */}
      {result && (
        <section aria-live="polite" className="space-y-5">
          {result.isUncertain && (
            <div className="flex items-start gap-3 rounded-2xl border border-[#C8B380]/35 bg-[#1B1810] p-4 sm:p-5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C8B380]" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-[#EFE5CA]">
                  Не уверен в точном совпадении
                </p>
                <p className="text-[#C7BFA8] leading-relaxed">
                  По этому кадру сложно назвать фильм однозначно. Ниже показаны наиболее близкие гипотезы. Попробуйте загрузить кадр, где лучше видны лица актёров или ключевая сцена.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium tracking-wide text-[#70BE9F] uppercase">
                Визуальный разбор кадра
              </div>
              <div className="flex items-center gap-2 text-xs text-[#83928B] tabular-nums">
                {result.fromCache && <span>Из кэша КиноКода</span>}
                {typeof result.remainingQuota === 'number' && (
                  <>
                    {result.fromCache && <span aria-hidden="true">·</span>}
                    <span>Осталось попыток сегодня: {result.remainingQuota}</span>
                  </>
                )}
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#CBD5D0]">{result.reasoningSummary}</p>
          </div>

          {result.candidates.length > 0 ? (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                Возможные совпадения (до 3 вариантов)
              </h2>

              <div className="space-y-4">
                {result.candidates.map((cand, index) => {
                  const tmdb = cand.tmdbMatch;
                  const saved = tmdb ? isSaved(tmdb.id) : false;

                  return (
                    <article
                      key={`${cand.originalTitle}-${index}`}
                      className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101614] p-4 sm:flex-row sm:items-center sm:p-5"
                    >
                      <div className="w-24 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#151D1A] aspect-[2/3]">
                        {tmdb?.posterUrl ? (
                          <img
                            src={tmdb.posterUrl}
                            alt={tmdb.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#5A6D65]">
                            <Film className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#8D9C96] tabular-nums">
                          <span className="font-mono font-semibold text-[#5BC49B]">
                            Уверенность: {cand.confidence}%
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{confidenceLabel(cand.confidence)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{tmdb ? 'Проверено в TMDB' : 'Нет точной карточки в TMDB'}</span>
                        </div>

                        <h3 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                          {tmdb ? tmdb.title : cand.titleRu}{' '}
                          <span className="font-mono text-base font-normal text-[#8D9C96]">
                            ({tmdb?.year || cand.year || '—'})
                          </span>
                        </h3>

                        {cand.originalTitle && (
                          <p className="text-xs text-[#7F8E88]">{cand.originalTitle}</p>
                        )}

                        <p className="text-sm leading-relaxed text-[#BCC7C2]">{cand.clue}</p>

                        {tmdb && (
                          <div className="flex flex-wrap items-center gap-2.5 pt-2">
                            <Link
                              to={`/film/${tmdb.slug}`}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-4 py-2 text-sm font-medium text-white hover:bg-[#22966C]"
                            >
                              <span>Открыть фильм</span>
                              <ArrowRight className="h-4 w-4" />
                            </Link>

                            <button
                              type="button"
                              onClick={() => toggleItem(tmdb)}
                              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                                saved
                                  ? 'border-[#22966C] bg-[#143026] text-[#E6F9F0]'
                                  : 'border-white/[0.12] bg-[#141D1A] text-[#D7E0DC] hover:border-white/25'
                              }`}
                            >
                              <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                              <span>{saved ? 'В списке' : 'Хочу посмотреть'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-6 text-sm text-[#9AA7A1]">
              Не удалось подобрать ни одного варианта по этому кадру. Попробуйте загрузить другой скриншот.
            </div>
          )}
          <AdSlot ad={frameAd} />
        </section>
      )}
    </div>
  );
}
