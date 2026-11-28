import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/react/style.css';
import './example.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
