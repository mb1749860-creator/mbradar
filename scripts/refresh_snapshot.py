#!/usr/bin/env python3
"""Fetch ADS-B over Egypt from adsb.lol and publish data/snapshot.json to the repo.

Run by the agent (or a GitHub Action once a workflow-scoped token is available).
The app reads data/snapshot.json from its own origin as a fallback when the live
feeds cannot be reached through the relays.
"""
import base64, json, os, sys, time, urllib.request, urllib.error

OWNER, REPO, PATH = 'mb1749860-creator', 'mbradar', 'data/snapshot.json'
TOKEN_FILE = '/home/sandbox/.vault/github-token-mb1749860-creator-45180e/password'
CENTERS = [(31.2, 29.9), (28.0, 31.0), (26.0, 34.0), (23.5, 32.5)]


def fetch(la, lo):
    url = f'https://api.adsb.lol/v2/point/{la}/{lo}/250'
    req = urllib.request.Request(url, headers={'User-Agent': 'mbradar-snapshot/1.0'})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.load(r).get('ac', [])


def api(method, path, data=None):
    token = open(TOKEN_FILE).read().strip()
    req = urllib.request.Request('https://api.github.com' + path,
                                 data=json.dumps(data).encode() if data else None, method=method)
    req.add_header('Authorization', 'Bearer ' + token)
    req.add_header('Accept', 'application/vnd.github+json')
    req.add_header('User-Agent', 'mbradar-snapshot')
    if data:
        req.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, json.loads(r.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, {'message': e.read().decode()[:200]}


def main():
    ac = {}
    ok = 0
    for la, lo in CENTERS:
        try:
            for a in fetch(la, lo):
                if a.get('lat') is not None and a.get('lon') is not None:
                    ac[a['hex']] = a
            ok += 1
        except Exception as e:
            print('region failed', la, lo, e)
        time.sleep(1.2)
    payload = {'ts': int(time.time() * 1000), 'source': 'adsb.lol', 'regions': ok, 'ac': list(ac.values())}
    body = json.dumps(payload, separators=(',', ':'))

    if not os.path.exists(TOKEN_FILE):
        open(os.path.join(os.path.dirname(__file__), '..', 'data', 'snapshot.json'), 'w').write(body)
        print('no token: wrote local snapshot only', len(ac))
        return

    st, cur = api('GET', f'/repos/{OWNER}/{REPO}/contents/{PATH}?ref=main')
    sha = cur.get('sha') if st == 200 else None
    data = {'message': 'snapshot ' + time.strftime('%H:%M UTC', time.gmtime()),
            'content': base64.b64encode(body.encode()).decode(), 'branch': 'main'}
    if sha:
        data['sha'] = sha
    st, res = api('PUT', f'/repos/{OWNER}/{REPO}/contents/{PATH}', data)
    print('published', len(ac), 'aircraft; status', st)


if __name__ == '__main__':
    main()
