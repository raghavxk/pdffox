export const VIM_MODE_KEY = 'pdffox_vim_mode_v1';

export function isVimModeEnabled(): boolean {
  return window.localStorage.getItem(VIM_MODE_KEY) !== '0';
}

export function setVimModeEnabled(enabled: boolean): void {
  window.localStorage.setItem(VIM_MODE_KEY, enabled ? '1' : '0');
}

export interface VimBinding {
  key: string;
  desc: string;
}

export function createVimHelpModal(title: string, bindings: VimBinding[]): {
  toggle: () => void;
  close: () => void;
  isOpen: () => boolean;
} {
  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'background:rgba(9,9,11,0.72)',
    'backdrop-filter:blur(4px)',
    'display:none',
    'align-items:center',
    'justify-content:center',
    'z-index:200',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'width:min(420px,calc(100vw - 32px))',
    'background:#111114',
    'border:1px solid #2d2d37',
    'border-radius:10px',
    'padding:16px 18px',
    'box-shadow:0 16px 40px rgba(0,0,0,0.6)',
    'color:#f4f4f5',
    'font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif',
    'font-size:12.5px',
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText =
    'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid #1f1f26;';
  const hTitle = document.createElement('span');
  hTitle.style.cssText = 'font-weight:600;font-size:13px;';
  hTitle.textContent = title;
  const escHint = document.createElement('span');
  escHint.style.cssText = 'font-family:ui-monospace,monospace;font-size:11px;color:#71717a;';
  escHint.textContent = 'Esc / ?';
  header.append(hTitle, escHint);

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:7px;';

  for (const b of bindings) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;';
    const desc = document.createElement('span');
    desc.style.color = '#a1a1aa';
    desc.textContent = b.desc;
    const kbd = document.createElement('kbd');
    kbd.style.cssText =
      'font-family:ui-monospace,monospace;font-size:11px;padding:2px 6px;border-radius:4px;background:#1a1a22;border:1px solid #2d2d37;color:#f4f4f5;white-space:nowrap;';
    kbd.textContent = b.key;
    row.append(desc, kbd);
    list.appendChild(row);
  }

  card.append(header, list);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  function isOpen(): boolean {
    return overlay.style.display === 'flex';
  }

  function close(): void {
    overlay.style.display = 'none';
  }

  function toggle(): void {
    overlay.style.display = isOpen() ? 'none' : 'flex';
  }

  return { toggle, close, isOpen };
}
