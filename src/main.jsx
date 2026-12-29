import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.jsx';
import './styles/app.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent('finplan-sw-update'));
  },
  onRegisteredSW(_swUrl, reg) {
    if (!reg) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        reg.update().catch(() => {});
      }
    });
  }
});

window.__finplanUpdateSW = () => updateSW(true);

render(<App />, document.getElementById('app'));
