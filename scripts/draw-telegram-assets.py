import base64
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'docs' / 'telegram'
STYLESHEET = (ROOT / 'public' / 'styles.css').read_text(encoding='utf-8')
HERO = base64.b64encode((ROOT / 'public' / 'assets' / 'phone-shelf.webp').read_bytes()).decode('ascii')
LAYOUT = '''
.avatar { display: grid; place-items: center; width: 768px; height: 768px; background: var(--accent); }
.avatar .brand { --accent: var(--surface); padding: 0; transform: scale(19); }
.avatar .brand i { width: 21px; }
.banner { width: 640px; height: 360px; display: grid; grid-template-columns: 258px 1fr; }
.banner-copy { padding: 43px 16px 38px 35px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; }
.banner .brand { padding: 0; margin-bottom: 16px; }
.banner .brand i { width: 21px; transform-origin: left center; transform: scale(1.35); }
.banner h1 { font-size: 60px; line-height: 1.02; letter-spacing: -.075em; white-space: nowrap; }
.banner p { margin-top: 11px; font-size: 22px; font-weight: 600; line-height: 1.24; color: var(--muted); }
.banner-art { align-self: center; height: 260px; margin-right: 22px; border-radius: 22px; overflow: hidden; background: var(--tint); }
.banner-art img { width: 100%; height: 100%; object-fit: cover; }
'''


def export(page, name, size, markup):
    page.set_viewport_size({'width': size[0], 'height': size[1]})
    page.set_content(
        f'<!doctype html><html lang="ru"><meta charset="utf-8">'
        f'<style>{STYLESHEET}\n{LAYOUT}</style>{markup}</html>'
    )
    page.evaluate('Promise.all(Array.from(document.images, image => image.decode()))')
    if name == 'banner':
        assert page.locator('h1').evaluate('''heading => {
            const text = document.createRange();
            text.selectNodeContents(heading);
            const art = document.querySelector('.banner-art').getBoundingClientRect();
            const lines = [...text.getClientRects()];
            return lines.length === 1 && lines[0].right + 12 <= art.left;
        }'''), 'Название должно помещаться на одной строке до иллюстрации'
    page.screenshot(path=DESTINATION / f'{name}.png', animations='disabled')
    page.screenshot(path=DESTINATION / f'{name}.jpg', type='jpeg', quality=94, animations='disabled')


with sync_playwright() as playwright, playwright.chromium.launch() as browser:
    page = browser.new_page(reduced_motion='reduce')
    export(page, 'avatar', (768, 768),
           '<div class="avatar"><div class="brand" role="img" aria-label="Знак Полки"><i></i></div></div>')
    export(page, 'banner', (640, 360), f'''
        <div class="banner">
          <div class="banner-copy">
            <div class="brand" aria-hidden="true"><i></i></div>
            <h1>Полка</h1>
            <p>План<br>съёмки</p>
          </div>
          <div class="banner-art"><img alt="" src="data:image/webp;base64,{HERO}"></div>
        </div>
    ''')
