import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import DriverMode from './components/DriverMode.tsx';
import './index.css';

// Open the site with ?driver on the driver's phone.
const isDriver = new URLSearchParams(window.location.search).has('driver');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isDriver ? <DriverMode /> : <App />}
  </StrictMode>
);