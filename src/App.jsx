import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Navigate, Routes, Route } from 'react-router-dom';
import PwaHead from './components/PwaHead';
import MyPage from './pages/MyPage';
import Place from './pages/Place';
import PreTradeRitual from './pages/trading-rituals';
import Spending from './pages/Spending';

const Shopping = lazy(() => import('./pages/Shopping'));
const Recipes = lazy(() => import('./pages/Recipes'));
const RecipeCook = lazy(() => import('./pages/RecipeCook'));
const Year = lazy(() => import('./pages/Year'));
const Scoreboard = lazy(() => import('./pages/Scoreboard'));

function App() {
  return (
    <Router>
      <PwaHead />
      <Routes>
        <Route path="/" element={<MyPage />} />
        <Route path="/shopping" element={
          <Suspense fallback={<div className="min-h-screen bg-black" />}>
            <Shopping />
          </Suspense>
        } />
        <Route path="/shopping/share" element={<Navigate to="/shopping" replace />} />
        <Route path="/place" element={<Place />} />
        <Route path="/trading-rituals" element={<PreTradeRitual />} />
        <Route path="/spending" element={<Spending />} />
        <Route path="/recipes" element={
          <Suspense fallback={<div className="min-h-screen" style={{ background: '#f3efe6' }} />}>
            <Recipes />
          </Suspense>
        } />
        <Route path="/recipes/:recipeId" element={
          <Suspense fallback={<div className="min-h-screen" style={{ background: '#f3efe6' }} />}>
            <RecipeCook />
          </Suspense>
        } />
        <Route path="/year" element={
          <Suspense fallback={<div className="min-h-screen" style={{ background: '#f3efe6' }} />}>
            <Year />
          </Suspense>
        } />
        <Route path="/scoreboard" element={
          <Suspense fallback={<div className="min-h-screen bg-black" />}>
            <Scoreboard />
          </Suspense>
        } />
        <Route path="/scoreboard/demo" element={
          <Suspense fallback={<div className="min-h-screen bg-black" />}>
            <Scoreboard />
          </Suspense>
        } />
      </Routes>
    </Router>
  );
}

export default App;
