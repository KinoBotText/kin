import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Send, Share2 } from 'lucide-react';
import type { AdBanner, NewsArticle, SiteSettings } from '../types/cinema';
import { AdSlot } from '../components/AdSlot';
import { usePageSeo } from '../utils/seo';

interface NewsListPayload {
  news: NewsArticle[];
  ad: AdBanner | null;
  settings: SiteSettings;
}

interface NewsDetailPayload {
  article: NewsArticle;
  ad: AdBanner | null;
  settings: SiteSettings;
}

export function NewsPage() {
  const { slug } = useParams<{ slug?: string }>();
  const [listData, setListData] = useState<NewsListPayload | null>(null);
  const [detailData, setDetailData] = useState<NewsDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  usePageSeo({
    title: slug && detailData?.article
      ? `${detailData.article.title} | Новости КиноКода`
      : 'Новости кино — премьеры, фестивали и стриминг | КиноКод',
    description: slug && detailData?.article
      ? detailData.article.excerpt
      : 'Свежие новости киноиндустрии, обзоры фестивалей, даты цифровых релизов и подборки редакции КиноКода.',
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    window.scrollTo({ top: 0 });

    const endpoint = slug ? `/api/news/${encodeURIComponent(slug)}` : '/api/news';
    fetch(endpoint)
      .then((res) => {
        if (!res.ok) throw new Error(slug ? 'Публикация не найдена.' : 'Не удалось загрузить новости.');
        return res.json();
      })
      .then((payload) => {
        if (!active) return;
        if (slug) {
          setDetailData(payload as NewsDetailPayload);
          setListData(null);
        } else {
          setListData(payload as NewsListPayload);
          setDetailData(null);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const handleShare = async (title: string) => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // Fallback
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-12 w-72 animate-pulse rounded-xl bg-[#121916]" />
        <div className="h-64 animate-pulse rounded-2xl bg-[#121916]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#F1F5F3]">{error}</h1>
        <Link
          to="/news"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Ко всем новостям</span>
        </Link>
      </div>
    );
  }

  if (slug && detailData?.article) {
    const { article, ad, settings } = detailData;
    const paragraphs = article.content.split(/\n+/).filter(Boolean);

    return (
      <article className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/news"
          className="inline-flex min-h-[40px] items-center gap-2 text-sm text-[#9FB0A9] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Все новости кино</span>
        </Link>

        <header className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#83938D] tabular-nums">
            <span>{article.category}</span>
            <span aria-hidden="true">·</span>
            <span>{article.publishedAt}</span>
          </div>
          <h1 className="font-display text-3xl font-semibold leading-tight text-[#F4F7F5] sm:text-5xl">
            {article.title}
          </h1>
          <p className="text-base leading-relaxed text-[#A8B4AE]">{article.excerpt}</p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleShare(article.title)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#121916] px-4 py-2 text-sm font-medium text-[#E5ECE9] hover:border-white/25"
            >
              {copied ? <Check className="h-4 w-4 text-[#45B88E]" /> : <Share2 className="h-4 w-4" />}
              <span>{copied ? 'Ссылка скопирована' : 'Поделиться'}</span>
            </button>
            <a
              href={settings.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1B7A58]/40 bg-[#0F1B16] px-4 py-2 text-sm font-medium text-[#CBEAD9] hover:bg-[#162C23]"
            >
              <Send className="h-4 w-4" />
              <span>Наш Telegram</span>
            </a>
          </div>
        </header>

        <div className="aspect-[16/10] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121916]">
          <img
            src={article.coverUrl}
            alt={article.title}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        </div>

        <div className="space-y-5 text-[16px] leading-[1.75] text-[#D7E0DC]">
          {paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>

        <AdSlot ad={ad} />
      </article>
    );
  }

  const news = listData?.news ?? [];
  const lead = news[0];
  const rest = news.slice(1);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-medium tracking-widest text-[#70BE9F] uppercase">
          Редакция КиноКода
        </p>
        <h1 className="font-display text-3xl font-semibold text-[#F4F7F5] sm:text-5xl">
          Новости кино
        </h1>
      </header>

      {lead && (
        <Link
          to={`/news/${lead.slug}`}
          className="group grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101614] lg:grid-cols-12"
        >
          <div className="aspect-[4/3] overflow-hidden bg-[#151D1A] lg:col-span-7 lg:aspect-auto lg:h-full">
            <img
              src={lead.coverUrl}
              alt={lead.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </div>
          <div className="flex flex-col justify-center space-y-3 p-6 lg:col-span-5 lg:p-8">
            <div className="flex items-center gap-2 text-xs text-[#83938D] tabular-nums">
              <span>{lead.category}</span>
              <span aria-hidden="true">·</span>
              <span>{lead.publishedAt}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold leading-snug text-[#F1F5F3] transition-colors group-hover:text-[#5AC49C]">
              {lead.title}
            </h2>
            <p className="text-sm leading-relaxed text-[#9AA7A1]">{lead.excerpt}</p>
          </div>
        </Link>
      )}

      {/* Ad Placement 3: News Feed */}
      <AdSlot ad={listData?.ad} />

      {rest.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((article) => (
            <Link
              key={article.id}
              to={`/news/${article.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101614] transition-colors hover:border-white/20"
            >
              <div className="aspect-[4/3] overflow-hidden bg-[#151D1A]">
                <img
                  src={article.coverUrl}
                  alt={article.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex flex-1 flex-col space-y-2 p-5">
                <div className="flex items-center gap-2 text-xs text-[#83938D] tabular-nums">
                  <span>{article.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{article.publishedAt}</span>
                </div>
                <h3 className="text-base font-semibold leading-snug text-[#F1F5F3] transition-colors group-hover:text-[#5AC49C]">
                  {article.title}
                </h3>
                <p className="line-clamp-3 text-sm text-[#9AA7A1]">{article.excerpt}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
