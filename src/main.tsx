import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { SamenService } from './app/service';
import './ui/base.css';

const root = createRoot(document.getElementById('root')!);
SamenService.start().then(
  (service) =>
    root.render(
      <StrictMode>
        <App service={service} />
      </StrictMode>,
    ),
  (err: Error) => root.render(<p role="alert">Samen could not open its local database: {err.message}</p>),
);
