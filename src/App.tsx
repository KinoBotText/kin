/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { WatchlistProvider } from './hooks/useWatchlist';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { MoviePage } from './pages/MoviePage';
import { FrameFinderPage } from './pages/FrameFinderPage';
import { NewsPage } from './pages/NewsPage';
import { WatchlistPage } from './pages/WatchlistPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <WatchlistProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/film/:slug" element={<MoviePage />} />
            <Route path="/find-by-frame" element={<FrameFinderPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/news/:slug" element={<NewsPage />} />
            <Route path="/watchlist" element={<WatchlistPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </WatchlistProvider>
    </BrowserRouter>
  );
}
