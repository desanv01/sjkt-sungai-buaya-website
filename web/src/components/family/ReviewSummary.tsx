import type { Change } from '@/domain/home-changes'
import type { Lang } from '@/domain/family'
import { languages } from './labels'
import styles from './HomeReview.module.css'

export function ReviewSummary({changes,ui,lang,expanded=false}:{changes:Change[];ui:Lang;lang:Lang;expanded?:boolean}){
  const t=(ms:string,en:string,ta:string)=>({ms,en,ta})[ui]
  const names:Record<Change['area'],string>={
    notice:t('Pengumuman','Announcement','அறிவிப்பு'),
    post:t('Siaran','Post','பதிவு'),
    banner:t('Sepanduk','Banner','பதாகை'),
    design:t('Tema laman','Appearance','தோற்றம்'),
    rotation:t('Gerakan dan kad','Motion and cards','இயக்கமும் அட்டைகளும்'),
    site:t('Maklumat sekolah','School details','பள்ளி விவரங்கள்'),
    bulletin:t('Mesej bermusim','Seasonal message','பண்டிகைச் செய்தி'),
    page:t('Nama dan ucapan','Name and greetings','பெயரும் வாழ்த்துகளும்'),
    links:t('Pautan pintas','Shortcuts','குறுக்குவழிகள்'),
    photos:t('Sepanduk dan aktiviti halaman','Page banner and activity','பக்கப் பதாகையும் நிகழ்வும்'),
    blocks:t('Bahagian halaman','Page sections','பக்கப் பகுதிகள்'),
  }
  const status={
    added:t('Baharu','Added','சேர்க்கப்பட்டது'),removed:t('Dikeluarkan','Removed','நீக்கப்பட்டது'),
    changed:t('Diubah','Changed','மாறியது'), order:t('Disusun semula','Reordered','வரிசை மாறியது'),
  }
  if(!changes.length)return <p className={styles.neutral}>{t('Tiada perubahan pada paparan hari ini.','No visible changes for today.','இன்றைய காட்சியில் மாற்றங்கள் இல்லை.')}</p>
  return <details className={styles.changes} open={expanded||changes.length<=3}>
    <summary>{t('Perubahan berbanding laman semasa','Changes from the live site','தற்போதைய தளத்திலிருந்து மாற்றங்கள்')} · {changes.length}</summary>
    <ul>{changes.map((item,i)=><li key={i} data-draft-source={item.source}>
      <strong>{item.source==='page'?t('Halaman','Page content','பக்க உள்ளடக்கம்'):t('Laman utama','Homepage','முகப்பு')}</strong>
      <span>{status[item.status]} · {names[item.area]}{item.title && <> — <span lang={item.lang}>{item.title}</span></>}
        {item.title && item.lang && item.lang!==lang && <em>{t('Bahasa ganti','Fallback','மாற்று மொழி')} · {languages[item.lang]}</em>}
      </span>
    </li>)}</ul>
  </details>
}
