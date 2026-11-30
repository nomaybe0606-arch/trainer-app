import {createRoot} from 'react-dom/client';
import Workspace from './Workspace.tsx';
import '../../../src/design-system.css';
import './chat.css';
document.documentElement.classList.add('dark');document.documentElement.dataset.cfTheme='sand';
createRoot(document.getElementById('root')!).render(<Workspace/>);
