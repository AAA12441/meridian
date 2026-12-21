import { render } from 'preact';
import { installViewportFix } from './ui/viewportFix';
import './styles/main.css';
import './styles/casino22.css';
import './styles/conv.css';
import './styles/world.css';
import './styles/geo.css';
import './styles/funds.css';
import './styles/dividends.css';
import './styles/chat.css';
import './styles/ux.css';
import './styles/shell.css';
import './styles/simple.css';
import { App } from './ui/App';
import { boot, ready } from './ui/store';
import { startAudio } from './audio/bind';

function Root() {
  if (!ready.value) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', color: 'var(--sub)', background: 'var(--bg)' }}>市場を準備しています…</div>;
  return <App />;
}

render(<Root />, document.getElementById('app')!);
startAudio();
void boot();

installViewportFix();
