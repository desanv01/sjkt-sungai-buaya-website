import { useState } from 'react'
import type { Lang } from '@/domain/family'
import { languages, locales } from '@/components/family/labels'
import { localize } from '@/lib/public/content'
import { omittedLinks, type Link, type LinkLists } from './link-review'

export const text = (lang:Lang) => (ms:string, en:string, ta:string) => ({ms,en,ta})[lang]

export function compareLinks(published: LinkLists, proposed: LinkLists) {
  const navigation = omittedLinks(published.navigation, proposed.navigation)
  const shortcuts = omittedLinks(published.shortcuts, proposed.shortcuts)
  return { navigation, shortcuts, count: navigation.length + shortcuts.length }
}

function LinkList({ items, locale, ui }: { items: Link[]; locale: Lang; ui: Lang }) {
  if (!items.length) return <p>{text(ui)('Tiada pautan', 'No links', 'இணைப்புகள் இல்லை')}</p>
  return <ul>{items.map(({ label, href, children, newTab }, index) => {
    const value = localize(label, locale)
    return <li key={index}>
      <span lang={value.lang}>{value.text}</span>
      {newTab && <span aria-label={text(ui)('Tab baharu','New tab','புதிய தாவல்')} role="img"> ↗</span>}
      {href && <small dir="ltr">{href}</small>}
      {!!children?.length && <LinkList items={children} locale={locale} ui={ui} />}
    </li>
  })}</ul>
}

export function LinkComparison({ published, proposed, removed, ui }: {
  published: LinkLists; proposed: LinkLists; removed: ReturnType<typeof compareLinks>; ui: Lang
}) {
  const [chosenLocale, setLocale] = useState<Lang>()
  const locale = chosenLocale ?? ui
  const t = text(ui)
  const sections = {
    navigation: t('Menu utama','Main menu','முதன்மைப் பட்டி'),
    shortcuts: t('Perkhidmatan pantas','Quick services','விரைவுச் சேவைகள்'),
  }
  return <>
    <label className="sl-line">{t('Bahasa pautan','Link language','இணைப்பு மொழி')}
      <select id="sl-review-language" value={locale} onChange={event=>setLocale(event.target.value as Lang)}>
        {locales.map(code=><option key={code} value={code} lang={code}>{languages[code]}</option>)}
      </select>
    </label>
    {removed.count > 0 && <p className="sl-warning" id="sl-impact">
      <strong>{t('Pautan yang akan hilang','Links that will disappear','நீக்கப்படும் இணைப்புகள்')} · {removed.count}</strong>
      {t('Halaman masih diterbitkan. Hanya pautan di bawah akan hilang.',
        'These pages stay published. Only the links listed for removal will disappear.',
        'பக்கங்கள் தொடர்ந்து வெளியிடப்பட்டிருக்கும். கீழே குறிக்கப்பட்ட இணைப்புகள் மட்டும் நீக்கப்படும்.')}
    </p>}
    {(['navigation','shortcuts'] as const).map(key => <section key={key} data-section={key}>
      <h3>{sections[key]}</h3>
      <div className="sl-columns">
        <div data-version="published">
          <h4>{t('Kini diterbitkan','Published now','தற்போதைய வெளியீடு')}</h4>
          <LinkList items={published[key]} locale={locale} ui={ui} />
        </div>
        <div data-version="proposed">
          <h4>{t('Draf selepas diterbitkan','After publication','வெளியிட்ட பின்')}</h4>
          <LinkList items={proposed[key]} locale={locale} ui={ui} />
        </div>
      </div>
      {removed[key].length > 0 && <div className="sl-warning" data-version="removed">
        <h4>{t('Akan dikeluarkan daripada bahagian ini','Removed from this section','இந்தப் பகுதியிலிருந்து நீக்கப்படும் இணைப்புகள்')} · {removed[key].length}</h4>
        <LinkList items={removed[key]} locale={locale} ui={ui} />
      </div>}
    </section>)}
  </>
}
