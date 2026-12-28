import Image from 'next/image'
import type { Photo } from '@/domain/family'

export function PlacementImage({photo, alt}: {photo: Photo; alt: string}) {
  const framed = photo.crop || !!photo.rotate
  return <span style={{display:'block', overflow:'hidden', aspectRatio:framed ? '1' : undefined, borderRadius:10}}>
    <Image unoptimized width={1200} height={800} src={photo.src} alt={photo.decorative ? '' : alt}
      style={{
        display:'block', width:'100%', height:framed ? '100%' : 'auto', objectFit:photo.crop ? 'cover' : 'contain',
        objectPosition:(photo.focusX ?? 50) + '% ' + (photo.focusY ?? 50) + '%',
        transform:'rotate(' + (photo.rotate ?? 0) + 'deg)',
      }}/>
  </span>
}
