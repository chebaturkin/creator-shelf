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


def check_demo(browser, site):
    viewer, requests = webview(browser)
    viewer.goto(launch(site, 202))
    expect(viewer.get_by_text('Открытое демо')).to_be_visible()
    viewer.wait_for_function('window.shelfWebViewReady === true')
    select_and_save(viewer, 'stand')
    viewer.get_by_role('button', name='Поделиться', exact=False).click()
    expect(viewer.get_by_role('dialog')).to_be_visible()
    share = viewer.get_by_label('Ссылка на сборку').input_value()
    parsed = urlsplit(share)
    assert parse_qs(parsed.query) == {'demo': ['1']}
    assert set(parse_qs(parsed.fragment)) == {'s'}
    recipient, recipient_requests = webview(browser)
    recipient.goto(launch(share, 303))
    expect(recipient.get_by_text('Открытое демо')).to_be_visible()
    expect(recipient.locator('[data-card]')).to_have_count(1)
    expect(recipient.locator('[data-card=stand]').get_by_role('button', name='Добавлено')).to_be_visible()
    assert not requests and not recipient_requests
    print('Статический WebView: открытое демо и точный набор из ссылки без запросов к API')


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
        expect(author.get_by_text('Здесь появится набор после первого сохранения.')).to_be_visible()
        author.get_by_role('button', name='Сборки', exact=True).click()
        author.get_by_role('button', name='Из выпуска 02 Подкаст на одном столе').click()
        author.get_by_role('button', name='Поделиться', exact=False).click()
        expect(author.get_by_role('dialog')).to_be_visible()
        link = author.get_by_label('Ссылка на сборку').input_value()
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
        with sync_playwright() as playwright, playwright.webkit.launch() as browser:
            with static_site() as site:
                check_demo(browser, site)
            check_native(browser, Path(folder) / 'shelf.sqlite')


if __name__ == '__main__':
    main()
