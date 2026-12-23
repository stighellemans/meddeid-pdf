import { mount, sameOriginDetector } from './viewer.jsx';

const container = document.getElementById('pdf-viewer');
const route = container.dataset.meddeid;
const dispose = mount(container, route ? sameOriginDetector(route) : null);

if (import.meta.hot) import.meta.hot.dispose(dispose);
