import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { AuthGate } from './components/AuthGate';
import { DriveApp } from './DriveApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <DriveApp />
    </AuthGate>
  </StrictMode>,
);

// Installable as an app. The page itself opens offline; the files need the server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
}
