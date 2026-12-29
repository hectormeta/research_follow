import contextlib
import json
import sys

import update_news as news

feed = next(f for f in news.NEWS['feeds'] if f['id'] == 'portal')
with contextlib.redirect_stdout(sys.stderr):
    cards = news.fetch_portal(feed)
    for card in cards:
        card['cat'] = 'college'
        news.annotate(card)
        card.pop('_body', None)
print(json.dumps(cards))
