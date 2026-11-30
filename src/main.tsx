import { render } from 'preact';
import './styles/main.css';
import './styles/conv.css';
import { App } from './ui/App';
import { boot, ready } from './ui/store';

function Root() {
  if (!ready.value) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', color: '#8a9ab2' }}>市場を準備しています…</div>;
  return <App />;
}

render(<Root />, document.getElementById('app')!);
void boot();
