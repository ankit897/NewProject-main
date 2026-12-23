import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { resolveDataTarget } from './data-target';
import { inputs } from '#shell-inputs';

createRoot(document.getElementById('root')!).render(
  <App pathname={window.location.pathname} inputs={inputs} catalogueOrigin={import.meta.env.VITE_CATALOGUE_ORIGIN}
    dataTarget={resolveDataTarget(import.meta.env, window.location.hostname)} />,
);
