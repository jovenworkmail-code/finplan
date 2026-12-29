import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.jsx';
import './styles/app.css';

registerSW({ immediate: true });

render(<App />, document.getElementById('app'));
