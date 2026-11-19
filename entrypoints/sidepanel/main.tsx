import React from 'react';
import ReactDOM from 'react-dom/client';

import { AssistantPanel } from '@/features/conversation/components/AssistantPanel';

import './styles.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('The side panel root element was not found.');
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <AssistantPanel />
  </React.StrictMode>,
);
