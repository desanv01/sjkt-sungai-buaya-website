import { notFound } from 'next/navigation'
import Image from 'next/image'
import { isCmsConfigured, requireCmsSettings } from '@/cms-settings'
import { isStaffGoogleEnabled } from '@/cms/google-auth-config'
import { staffLoginDestination } from '@/cms/staff-routing'
import { publicSample } from '@/lib/public/content'
import { LocalLogin } from './LocalLogin'
import './login.css'

export const metadata = { title: 'Log masuk guru' }

export const dynamic = 'force-dynamic'
export default async function SignIn({searchParams}:{searchParams:Promise<{error?:string;next?:string;returnTo?:string}>}) {
  if(!isCmsConfigured())notFound()
  const google=isStaffGoogleEnabled()
  const local=['localhost','127.0.0.1','[::1]'].includes(new URL(requireCmsSettings().origin).hostname)
  const {error,next,returnTo}=await searchParams
  const destination = staffLoginDestination(next ?? returnTo)
  return <main className="studio-login">
    <section>
      {process.env.NEXT_PUBLIC_SCHOOL_ARTWORK==='true'&&<Image width={82} height={77} src="/school-crest.png" alt="" unoptimized/>}
      <h1>{publicSample.schoolName.ms}</h1>
      <p lang="ta">{publicSample.schoolName.ta}</p>
      {(!local || google) && <h2>Portal Guru</h2>}
      {google?<form method="post" action="/api/staff/auth/google">
        <input type="hidden" name="returnTo" value={destination}/>
        <details><summary>Ada kod jemputan?</summary><label>Kod jemputan<input name="invite" autoComplete="off" spellCheck={false} maxLength={43} pattern="[-a-zA-Z0-9_]{43}"/></label></details>
        <button type="submit">Log masuk dengan Google</button>
      </form>:local?<LocalLogin destination={destination}/>:<p>Log masuk belum tersedia. Hubungi pentadbir sekolah.</p>}
      {error&&<p role="alert">Akses tidak dapat disahkan. Gunakan akaun yang diluluskan oleh sekolah.</p>}
      {(!local || google) && <small>Perlu bantuan atau jemputan? Hubungi pentadbir sekolah.</small>}
    </section>
  </main>
}
