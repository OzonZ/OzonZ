import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import FlowerApp from './FlowerApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <FlowerApp />
  </StrictMode>
);
