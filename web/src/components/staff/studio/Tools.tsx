import { PortalIcon } from '@/components/public/PortalIcon'

const shapes = {
  undo: 'M8 5 3 10l5 5M4 10h10a6 6 0 010 12',
  redo: 'm16 5 5 5-5 5m4-5H10a6 6 0 000 12',
  preview:'M3 16V4h16v4M1 19h12M15 10h7v11h-7z',
  link:'M10 14l4-4M8 10l-3 3a4 4 0 006 6l3-3m-4-8 3-3a4 4 0 016 6l-3 3',
  settings:'M3 5h9m4 0h5M3 12h3m4 0h11M3 19h10m4 0h4M12 3h4v4h-4zM6 10h4v4H6zM13 17h4v4h-4z',
  text:'M4 6V4h16v2M12 4v16m-4 0h8',
  add:'M12 4v16M4 12h16', more:'M12 5h.1m-.1 7h.1m-.1 7h.1',
  phone:'M7 2h10v20H7zM11 19h2', tablet:'M4 3h16v18H4zM11 18h2',
  desktop:'M2 3h20v14H2zM12 17v4m-5 0h10',
  history:'M3 4v6h6M3 10a9 9 0 119 11 9 9 0 01-8-5m8-9v6l3 2',
  back:'M14 5l-7 7 7 7', check:'M4 12l5 5L20 6', up:'m5 15 7-7 7 7',
  copy:'M8 8h12v13H8zM16 4H4v13', trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  folder:'M3 5h7l2 2h9v13H3z', embed:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  exit:'M12 4H4v16h8m-2-8h12m-5-5 5 5-5 5',
}
export function Icon({name,size=21}:{name:string;size?:number}) {
  if (!Object.hasOwn(shapes,name)) return <PortalIcon name={name} size={size}/>
  return <svg viewBox="0 0 24 24" fill="none" width={size} height={size} stroke="currentColor"
    strokeWidth={name==='more'?3.5:1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={shapes[name as keyof typeof shapes]}/>
  </svg>
}
export function Tool({ icon,label,onClick,disabled,active }: {
  icon:string;label:string;onClick:()=>void;disabled?:boolean;active?:boolean
}) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} disabled={disabled}
    className="st-tool" onClick={onClick}><Icon name={icon}/></button>
}
