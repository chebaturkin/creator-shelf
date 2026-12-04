import functools
import hashlib
import hmac
import http.server
import json
import os
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = 'webview-test-fixture'
SDK = '''
const fragment = new URLSearchParams(location.hash.slice(1));
window.Telegram = { WebApp: {
  initData: fragment.get('tgWebAppData'),
  ready() { window.shelfWebViewReady = true; },
  expand() {},
}};
'''


class StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


@contextmanager
def static_site():
    handler = functools.partial(StaticHandler, directory=ROOT / 'public')
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


@contextmanager
def node_site(database):
    entry = '''
import { createShelfServer } from './server.js';
const server = createShelfServer({
  token: process.env.SHELF_FIXTURE,
  databasePath: process.env.SHELF_FIXTURE_DB,
  authorIds: ['101'],
  botName: 'CreatorShelfBot',
  miniApp: 'fixture',
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
'''
    with subprocess.Popen(
        ['node', '--input-type=module', '-e', entry], cwd=ROOT, text=True,
        env={**os.environ, 'SHELF_FIXTURE': FIXTURE, 'SHELF_FIXTURE_DB': str(database)},
        stdout=subprocess.PIPE,
    ) as server:
        try:
            yield f'http://127.0.0.1:{int(server.stdout.readline())}/'
        finally:
            server.terminate()
            server.wait(timeout=5)


def launch(url, actor, invite=''):
    fields = {'auth_date': str(int(time.time())), 'user': json.dumps({'id': actor})}
    if invite:
        fields['start_param'] = invite
    secret = hmac.new(b'WebAppData', FIXTURE.encode(), hashlib.sha256).digest()
    message = '\n'.join(f'{key}={value}' for key, value in sorted(fields.items()))
    fields['hash'] = hmac.new(secret, message.encode(), hashlib.sha256).hexdigest()
    parsed = urlsplit(url)
    telegram = urlencode({'tgWebAppData': urlencode(fields), 'tgWebAppPlatform': 'ios'})
    fragment = f'{parsed.fragment}&{telegram}' if parsed.fragment else telegram
    return urlunsplit(parsed._replace(fragment=fragment))


def webview(browser):
    page = browser.new_page(viewport={'width': 390, 'height': 820})
    page.route('https://telegram.org/js/telegram-web-app.js', lambda route: route.fulfill(
        content_type='application/javascript', body=SDK,
    ))
    requests = []
    page.on('request', lambda request: requests.append(request.method) if '/api/' in request.url else None)
    return page, requests


def select_and_save(page, item):
    page.locator(f'[data-card={item}]').get_by_role('button', name='Добавить').click()
    page.get_by_role('button', name='Сохранить набор').click()
    expect(page.get_by_role('heading', name='Мои наборы')).to_be_visible()


def share_link(page):
    page.get_by_role('button', name='Поделиться', exact=False).click()
    expect(page.get_by_role('dialog')).to_be_visible()
    return page.get_by_label('Ссылка на сборку').input_value()


def check_demo(browser, site):
    viewer, requests = webview(browser)
    viewer.goto(launch(site, 202))
    expect(viewer.get_by_text('Открытое демо')).to_be_visible()
    viewer.wait_for_function('window.shelfWebViewReady === true')
    select_and_save(viewer, 'stand')
    link = share_link(viewer)
    parsed = urlsplit(link)
    assert parse_qs(parsed.query) == {'demo': ['1']}
    assert set(parse_qs(parsed.fragment)) == {'s'}
    recipient, recipient_requests = webview(browser)
    recipient.goto(launch(link, 303))
    expect(recipient.get_by_text('Открытое демо')).to_be_visible()
    expect(recipient.locator('[data-card]')).to_have_count(1)
    expect(recipient.locator('[data-card=stand]').get_by_role('button', name='Добавлено')).to_be_visible()
    assert not requests and not recipient_requests
    print('Статический WebView: открытое демо и точный набор из ссылки без запросов к API')


def check_mobile(browser, site):
    page = browser.new_page(viewport={'width': 320, 'height': 640}, reduced_motion='reduce')
    tracks = (('podcast', 'Подкаст на одном столе'), ('phone', 'Съёмка на телефон'))
    for collection, title in tracks:
        page.goto(site + '?c=' + collection)
        expect(page.get_by_role('heading', name=title)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') == 320
        first_action = page.locator('[data-card] [data-status=add]').first.bounding_box()
        assert first_action and first_action['height'] >= 44
        assert first_action['y'] + first_action['height'] <= 640, first_action
        expect(page.get_by_role('button', name='Сохранить набор')).to_be_hidden()

    page.get_by_role('button', name='Мои наборы', exact=True).click()
    expect(page.get_by_text('Отметь нужные вещи в сборке и сохрани набор.')).to_be_visible()
    page.get_by_role('button', name='К сборкам').click()
    page.get_by_role('button', name='Из выпуска 01 Съёмка на телефон').click()
    lav = page.locator('[data-card=lav] [data-status=add]')
    stand = page.locator('[data-card=stand] [data-status=own]')
    lav.click()
    stand.click()
    animation = page.locator('.tray-items .arrived')
    expect(animation).to_have_attribute('src', './assets/stand.webp')
    assert animation.evaluate('element => getComputedStyle(element).animationName') == 'none'
    expect(page.locator('.tray-label')).to_contain_text('2 из 4 отмечено')
    expect(page.locator('.tray-label')).to_contain_text('1 уже есть · 1 добавить')
    for item in ('light', 'earbuds'):
        page.locator(f'[data-card={item}] [data-status=add]').click()
    expect(page.locator('.tray-label')).to_contain_text('4 из 4 отмечено')
    expect(page.locator('.tray-label')).to_contain_text('1 уже есть · 3 добавить')
    for item in ('light', 'earbuds'):
        page.locator(f'[data-card={item}] [data-status=add]').click()
    link = share_link(page)
    assert parse_qs(urlsplit(link).query) == {'demo': ['1']}
    expect(page.get_by_text('Ссылка откроет эту сборку из выпуска.')).to_be_visible()
    page.get_by_role('button', name='Закрыть').click()
    expect(lav).to_have_attribute('aria-pressed', 'true')
    expect(stand).to_have_attribute('aria-pressed', 'true')

    lav.click()
    page.get_by_role('button', name='Сохранить набор').click()
    expect(page.locator('.saved-card li')).to_have_count(1)
    page.get_by_role('button', name='Сборки', exact=True).click()
    page.get_by_role('button', name='Из выпуска 01 Съёмка на телефон').click()
    lav.click()
    page.get_by_role('button', name='Мои наборы', exact=False).click()
    page.get_by_role('button', name='Открыть набор').click()
    expect(page.get_by_text('Твой набор')).to_be_visible()
    expect(page.locator('[data-card]')).to_have_count(1)
    page.get_by_role('button', name='Сборки', exact=True).click()
    page.get_by_role('button', name='Из выпуска 01 Съёмка на телефон').click()
    expect(lav).to_have_attribute('aria-pressed', 'true')
    expect(stand).to_have_attribute('aria-pressed', 'true')
    print(f'{browser.browser_type.name} 320×640: прямые ссылки, первый экран, пустой набор, передача, возврат к выбору и reduced motion')


def check_reshares(browser, site):
    sender, _ = webview(browser)
    sender.goto(launch(site, 303))
    sender.locator('[data-card=stand] [data-status=add]').click()
    select_and_save(sender, 'lav')
    invite = parse_qs(urlsplit(share_link(sender)).query)['startapp'][0]

    viewer, _ = webview(browser)
    viewer.goto(launch(site, 404, invite))
    expect(viewer.locator('[data-card]')).to_have_count(2)
    viewer.locator('[data-card=stand] [data-status=add]').click()
    viewer.get_by_role('button', name='Сохранить набор').click()
    expect(viewer.locator('.saved-card li')).to_have_count(1)
    forwarded = parse_qs(urlsplit(share_link(viewer)).query)['startapp'][0]

    recipient, _ = webview(browser)
    recipient.goto(launch(site, 505, forwarded))
    expect(recipient.locator('[data-card]')).to_have_count(1)
    expect(recipient.locator('[data-card=lav]')).to_be_visible()
    print('Пересылка из приватного WebView: открывается сохранённый выбор второго участника')


def check_native(browser, database):
    author, author_requests = webview(browser)
    viewer, _ = webview(browser)
    with node_site(database) as site:
        offline, _ = webview(browser)
        offline.route('**/api/action', lambda route: route.abort())
        offline.goto(launch(site, 202))
        expect(offline.get_by_role('button', name='Повторить подключение')).to_be_visible()
        expect(offline.get_by_text('Открытое демо')).to_have_count(0)
        expect(offline.get_by_role('button', name='Режим автора')).to_be_hidden()

        author.goto(launch(site + '?demo=1', 101))
        expect(author.get_by_text('Открытое демо')).to_be_visible()
        select_and_save(author, 'stand')
        assert not author_requests

        author.goto(launch(site, 101))
        expect(author.get_by_role('button', name='Режим автора')).to_be_visible()
        expect(author.get_by_text('Открытое демо')).to_have_count(0)
        author.get_by_role('button', name='Мои наборы').click()
        expect(author.get_by_text('Отметь нужные вещи в сборке и сохрани набор.')).to_be_visible()
        author.get_by_role('button', name='Сборки', exact=True).click()
        author.get_by_role('button', name='Из выпуска 02 Подкаст на одном столе').click()
        link = share_link(author)
        assert link.startswith('https://t.me/CreatorShelfBot/fixture?startapp=')
        invite = parse_qs(urlsplit(link).query)['startapp'][0]

        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='Подкаст на одном столе')).to_be_visible()
        expect(viewer.get_by_role('button', name='Режим автора')).to_be_hidden()
        with viewer.expect_response(lambda response: response.url.endswith('/api/action')) as saved:
            select_and_save(viewer, 'mic')
        assert saved.value.json()['activated'] is True

    with node_site(database) as site:
        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='Подкаст на одном столе')).to_be_visible()
        viewer.get_by_role('button', name='Мои наборы', exact=False).click()
        expect(viewer.get_by_text('Динамический USB-микрофон')).to_be_visible()
        check_reshares(browser, site)
        viewer.get_by_role('button', name='Открыть набор').click()
        with viewer.expect_response(lambda response: response.url.endswith('/api/action')) as saved:
            viewer.get_by_role('button', name='Сохранить набор').click()
            expect(viewer.get_by_role('heading', name='Мои наборы')).to_be_visible()
        assert saved.value.json()['activated'] is False

        author.goto(launch(site, 101))
        author.get_by_role('button', name='Режим автора').click()
        author.get_by_role('button', name='Отозвать ссылку').click()
        expect(author.get_by_text('Ссылка отозвана')).to_be_visible()
        viewer.goto('about:blank')
        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='Не удалось открыть сборку')).to_be_visible()
        viewer.get_by_role('button', name='Мои наборы', exact=False).click()
        expect(viewer.get_by_text('Динамический USB-микрофон')).to_be_visible()
    print('Частный WebView: раздельные данные, роли, первая активация, перезапуск SQLite и отзыв ссылки')


def main():
    with tempfile.TemporaryDirectory(prefix='.webview-', dir=ROOT) as folder:
        with sync_playwright() as playwright:
            with static_site() as site:
                with playwright.chromium.launch() as chromium:
                    check_mobile(chromium, site)
                with playwright.webkit.launch() as webkit:
                    check_mobile(webkit, site)
                    check_demo(webkit, site)
            with playwright.webkit.launch() as webkit:
                check_native(webkit, Path(folder) / 'shelf.sqlite')


if __name__ == '__main__':
    main()
