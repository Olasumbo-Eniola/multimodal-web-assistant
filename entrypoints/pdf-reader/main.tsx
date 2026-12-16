import { createRoot } from 'react-dom/client';

import { PdfReader } from '@/features/pdf/reader/PdfReader';

import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('The PDF reader root element was not found.');

createRoot(root).render(<PdfReader openFromTab={new URLSearchParams(location.search).get('from') === 'tab'} />);
