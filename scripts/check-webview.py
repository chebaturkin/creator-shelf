import base64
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


def to_stage(page, stage):
    page.locator('.step-menu [data-stage=' + stage + ']').click()


def review(page):
    to_stage(page, 'light')
    page.get_by_role('button', name='Посмотреть план').click()
    expect(page.get_by_role('heading', name='План съёмки')).to_be_visible()


def save(page, label='Сохранить план'):
    page.get_by_role('button', name=label).click()
    expect(page.get_by_role('button', name='Поделиться планом')).to_be_visible()


def share_link(page, label='Поделиться планом'):
    page.get_by_role('button', name=label).click()
    expect(page.get_by_role('dialog')).to_be_visible()
    return page.get_by_label('Ссылка', exact=True).input_value()


def complete_phone(page):
    page.locator('[data-action=collection][data-id=phone]').click()
    page.get_by_role('button', name='Возьму замену', exact=False).click()
    page.get_by_role('button', name='Дальше к звуку').click()
    page.get_by_text('Свой вариант', exact=True).click()
    page.get_by_label('Что используешь?').fill('Моя USB-C гарнитура')
    page.get_by_role('button', name='Выбрать', exact=True).click()
    page.get_by_role('button', name='Дальше к свету').click()
    page.get_by_role('button', name='Уже есть', exact=False).click()
    expect(page.get_by_text('3 из 3 шагов решено')).to_be_visible()
    page.get_by_role('button', name='Посмотреть план').click()


def legacy_url(site):
    legacy = {
        'id': 'phone', 'kind': 'kit', 'title': 'Съёмка на телефон', 'theme': 'peach', 'hero': 'phone-shelf',
        'items': [
            {'id': 'stand', 'name': 'Мой штатив', 'role': 'Держит телефон', 'art': 'stand', 'status': 'own'},
            {'id': 'lav', 'name': 'Петличка из старой ссылки', 'role': 'Пишет голос', 'art': 'lav', 'status': 'add'},
        ],
    }
    token = base64.urlsafe_b64encode(json.dumps(legacy).encode()).decode().rstrip('=')
    return site + '?demo=1#s=' + token


def check_returning_viewer(browser, site):
    old_catalog = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e',
         "import { legacyCatalog } from './public/legacy-catalog.js'; console.log(JSON.stringify(legacyCatalog));"],
        cwd=ROOT, text=True,
    ))
    phone, podcast = old_catalog
    phone['title'] = 'Телефон в моей студии'
    saved = {**podcast, 'kind': 'kit', 'items': [{**podcast['items'][0], 'status': 'own'}]}
    storage = json.dumps({'collections': old_catalog, 'saved': {'podcast': saved}})
    page = browser.new_page(viewport={'width': 320, 'height': 640})
    page.add_init_script(
        "if (!localStorage.getItem('creator-shelf-v1')) localStorage.setItem('creator-shelf-v1', "
        + json.dumps(storage) + ')'
    )
    page.goto(site + '?c=podcast')
    expect(page.get_by_role('heading', name='Подкаст за столом')).to_be_visible()
    expect(page.get_by_text('Телефон на стойке', exact=True)).to_be_visible()
    to_stage(page, 'light')
    expect(page.get_by_text('Лампа сбоку от стола', exact=True)).to_be_visible()
    page.get_by_role('button', name='Мои планы').click()
    page.get_by_role('button', name='Открыть план').click()
    expect(page.locator('[data-entry]')).to_have_count(1)
    expect(page.locator('[data-entry=mic]')).to_have_text(saved['items'][0]['name'])
    page.goto(site + '?c=phone')
    expect(page.get_by_role('heading', name='Телефон в моей студии')).to_be_visible()
    print('Возврат с прежней локальной версией: новые подсказки, сохранённый план и правка автора')


def check_mobile(browser, site):
    page = browser.new_page(viewport={'width': 320, 'height': 640}, reduced_motion='reduce')
    page.goto(site)
    expect(page.get_by_role('heading', name='Что снимаем?')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth') == 320
    visible = page.locator('button').evaluate_all('(buttons) => buttons.filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height && r.bottom <= innerHeight }).length')
    assert visible <= 5, visible
    page.get_by_role('button', name='Мои планы').click()
    expect(page.get_by_text('Выбери, что снимаешь, и сохрани первый план.')).to_be_visible()
    page.get_by_role('button', name='К задачам').click()
    complete_phone(page)
    expect(page.locator('[data-entry]')).to_have_count(3)
    expect(page.locator('[data-entry=stand]')).to_have_text('Стопка книг и широкая устойчивая опора.')
    expect(page.locator('[data-entry=lav]')).to_have_text('Моя USB-C гарнитура')
    for label in ('кадр', 'звук', 'свет'):
        expect(page.get_by_role('button', name='Изменить ' + label)).to_be_visible()
    save_button = page.get_by_role('button', name='Сохранить план').bounding_box()
    assert save_button and save_button['y'] + save_button['height'] <= 640, save_button
    save(page)
    link = share_link(page)
    parsed = urlsplit(link)
    assert parse_qs(parsed.query) == {'demo': ['1']}
    assert set(parse_qs(parsed.fragment)) == {'s'}
    recipient = browser.new_page(viewport={'width': 320, 'height': 640})
    recipient.goto(link)
    expect(recipient.locator('[data-entry]')).to_have_count(3)
    expect(recipient.locator('[data-entry=lav]')).to_have_text('Моя USB-C гарнитура')
    recipient.goto(legacy_url(site))
    expect(recipient.locator('[data-entry]')).to_have_count(2)
    expect(recipient.get_by_text('Петличка из старой ссылки')).to_be_visible()
    expect(recipient.get_by_text('Нужно подготовить')).to_be_visible()

    page.goto(site + '?c=podcast')
    expect(page.get_by_role('heading', name='Подкаст за столом')).to_be_visible()
    expect(page.get_by_role('link', name='Разбор Shure')).to_have_attribute('href', 'https://www.youtube.com/watch?v=_Uk0YJN_mws')
    to_stage(page, 'sound')
    assert page.locator('.stage-panel').evaluate('el => getComputedStyle(el).animationName') == 'none'
    page.get_by_role('button', name='Уже есть', exact=False).click()
    review(page)
    expect(page.locator('[data-entry]')).to_have_count(1)
    expect(page.get_by_text('Ещё выбрать', exact=True)).to_have_count(2)
    save(page)
    print(f'{browser.browser_type.name} 320×640: выбор съёмки, три шага, замена, свой вариант, частичный план, свежая и старая ссылки')


def check_demo(browser, site):
    viewer, requests = webview(browser)
    viewer.goto(launch(site, 202))
    expect(viewer.get_by_text('Демо · планы в этом браузере')).to_be_visible()
    viewer.wait_for_function('window.shelfWebViewReady === true')
    complete_phone(viewer)
    save(viewer)
    link = share_link(viewer)
    recipient, recipient_requests = webview(browser)
    recipient.goto(launch(link, 303))
    expect(recipient.get_by_text('Моя USB-C гарнитура')).to_be_visible()
    assert not requests and not recipient_requests
    print('Статический WebView: план и точная ссылка без API')


def check_reshares(browser, site):
    sender, _ = webview(browser)
    sender.goto(launch(site, 303))
    complete_phone(sender)
    save(sender)
    invite = parse_qs(urlsplit(share_link(sender)).query)['startapp'][0]

    viewer, _ = webview(browser)
    viewer.goto(launch(site, 404, invite))
    expect(viewer.locator('[data-entry]')).to_have_count(3)
    viewer.get_by_role('button', name='Настроить под себя').click()
    viewer.get_by_role('button', name='Снять отметку').click()
    review(viewer)
    save(viewer)
    forwarded = parse_qs(urlsplit(share_link(viewer)).query)['startapp'][0]

    recipient, _ = webview(browser)
    recipient.goto(launch(site, 505, forwarded))
    expect(recipient.locator('[data-entry]')).to_have_count(2)
    expect(recipient.get_by_text('Моя USB-C гарнитура')).to_be_visible()
    print('Пересылка из приватного WebView: открыт новый план второго участника')


def check_native(browser, database):
    author, author_requests = webview(browser)
    viewer, _ = webview(browser)
    with node_site(database) as site:
        offline, _ = webview(browser)
        offline.route('**/api/action', lambda route: route.abort())
        offline.goto(launch(site, 202))
        expect(offline.get_by_role('button', name='Повторить подключение')).to_be_visible()
        expect(offline.get_by_text('Демо · планы в этом браузере')).to_have_count(0)
        expect(offline.get_by_role('button', name='Режим автора')).to_be_hidden()

        author.goto(launch(site + '?demo=1', 101))
        expect(author.get_by_text('Демо · планы в этом браузере')).to_be_visible()
        complete_phone(author)
        save(author)
        assert not author_requests
        author.goto(launch(site, 101))
        expect(author.get_by_role('button', name='Режим автора')).to_be_visible()
        expect(author.get_by_text('Демо · планы в этом браузере')).to_have_count(0)
        author.get_by_role('button', name='Мои планы').click()
        expect(author.get_by_text('Выбери, что снимаешь, и сохрани первый план.')).to_be_visible()
        author.get_by_role('button', name='К задачам').click()
        author.locator('[data-action=collection][data-id=podcast]').click()
        link = share_link(author, 'Поделиться задачей')
        assert link.startswith('https://t.me/CreatorShelfBot/fixture?startapp=')
        invite = parse_qs(urlsplit(link).query)['startapp'][0]
        author.get_by_role('button', name='Закрыть').click()
        author.get_by_role('button', name='Режим автора').click()
        author.get_by_label('Что снимаем?', exact=True).fill('Пробный подкаст')
        author.get_by_role('button', name='Сохранить выпуск').click()
        expect(author.get_by_role('heading', name='Пробный подкаст')).to_be_visible()

        direct, _ = webview(browser)
        direct.goto(launch(site, 606, 'c_phone'))
        expect(direct.get_by_role('heading', name='Разговор на телефон')).to_be_visible()
        expect(direct.get_by_role('heading', name='Что снимаем?')).to_have_count(0)
        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='Подкаст за столом')).to_be_visible()
        expect(viewer.get_by_role('button', name='Режим автора')).to_be_hidden()
        to_stage(viewer, 'sound')
        viewer.get_by_role('button', name='Возьму замену', exact=False).click()
        review(viewer)
        with viewer.expect_response(lambda response: response.url.endswith('/api/action')) as saved:
            save(viewer)
        assert saved.value.json()['activated'] is True

    with node_site(database) as site:
        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='Подкаст за столом')).to_be_visible()
        viewer.get_by_role('button', name='Мои планы').click()
        viewer.get_by_role('button', name='Открыть план').click()
        expect(viewer.get_by_text('Гарнитура в тихой комнате.')).to_be_visible()
        viewer.get_by_role('button', name='Изменить план').click()
        review(viewer)
        with viewer.expect_response(lambda response: response.url.endswith('/api/action')) as saved:
            save(viewer)
        assert saved.value.json()['activated'] is False

        author.goto(launch(site, 101))
        author.get_by_role('button', name='Режим автора').click()
        author.get_by_role('button', name='Отозвать ссылку').click()
        expect(author.get_by_text('Ссылка отозвана')).to_be_visible()
        viewer.goto('about:blank')
        viewer.goto(launch(site, 202, invite))
        expect(viewer.get_by_role('heading', name='План по ссылке недоступен')).to_be_visible()
        viewer.get_by_role('button', name='Мои планы').click()
        viewer.get_by_role('button', name='Открыть план').click()
        expect(viewer.get_by_text('Гарнитура в тихой комнате.')).to_be_visible()
        check_reshares(browser, site)
    print('Приватный WebView: c_, s_, роли, единственная активация, перезапуск SQLite и отзыв ссылки')


def main():
    with tempfile.TemporaryDirectory(prefix='.webview-', dir=ROOT) as folder:
        with sync_playwright() as playwright:
            with static_site() as site:
                with playwright.chromium.launch() as chromium:
                    check_mobile(chromium, site)
                with playwright.webkit.launch() as webkit:
                    check_mobile(webkit, site)
                    check_demo(webkit, site)
                    check_returning_viewer(webkit, site)
            with playwright.webkit.launch() as webkit:
                check_native(webkit, Path(folder) / 'shelf.sqlite')


if __name__ == '__main__':
    main()
