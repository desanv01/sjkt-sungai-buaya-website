'use client'
import type { ReactNode } from 'react'
import { formatActivityDate, type PublicImage, type Locale } from '../../lib/public/content'
import type { PortalText, PortalPicture } from '../../domain/school-settings'
import { useSchoolSettings } from './SchoolSettings'
import { SchoolImage } from './SchoolImage'

export function PortalTextValue({field,locale,initial,lang=locale}:{field:PortalText;locale:Locale;initial:string;lang?:Locale}) {
  const {settings}=useSchoolSettings()
  const value=settings.portal?.[field]?.[locale]?.trim()
  return <span data-edit-tool="homeDetails" data-edit-field={field} data-portal-default={initial}
    data-edit-lang={value?locale:lang} lang={value?locale:lang}>{value||initial}</span>
}

export function FeaturedDate({initial,locale}:{initial:string;locale:Locale}){
  const {settings}=useSchoolSettings()
  const date=settings.portal?.featuredDate||initial
  return <time data-edit-tool="homeDetails" data-edit-field="featuredDate" dateTime={date}
    data-portal-default={initial}>{formatActivityDate(date,locale)}</time>
}

export function PortalArtwork({field,locale,initial,sizes,children}:{field:PortalPicture;locale:Locale;initial?:PublicImage;sizes:string;children?:ReactNode}){
  const {settings}=useSchoolSettings()
  const item=settings.portal?.[field]
  const image=item?.src?{src:item.src,alt:item.alt[locale]||item.alt.ms,width:initial?.width||1200,height:initial?.height||400}:initial
  return <span className="portal-picture-slot" data-replaced={item?.src?true:undefined} data-edit-tool="homeDetails" data-edit-field={field}>
    {image?<SchoolImage image={image} sizes={sizes}/>:children}
  </span>
}