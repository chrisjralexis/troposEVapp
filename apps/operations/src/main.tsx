import { createRoot } from 'react-dom/client';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './template.css';
import { OpsApp } from './OpsApp';

const params = new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(<OpsApp startRole={params.get('role') ?? undefined} startView={params.get('view') ?? undefined} mode={params.get('mode') === 'demo' ? 'demo' : 'live'} />);
