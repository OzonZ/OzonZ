import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import SorryApp from './SorryApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SorryApp />
  </StrictMode>
);
