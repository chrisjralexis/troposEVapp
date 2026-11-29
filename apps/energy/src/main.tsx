import { createRoot } from 'react-dom/client';
import { toCssVariables } from '@tropos/design-tokens';
import { App } from './App';
import './styles.css';

const style = document.createElement('style');
style.textContent = toCssVariables();
document.head.appendChild(style);
createRoot(document.getElementById('root')!).render(<App />);
