import { createContext, useContext } from 'react'
import type { Lang } from '@/domain/family'
import type { ReviewGroup, ReviewIssue } from './publicationReview'
import { Thumbnail } from './StudioControls'
import { localize } from './publicationReview'
import styles from './ReviewFields.module.css'

export const ReviewFields = createContext<ReviewIssue[]>([])

export function useReviewField() {
  const issues=useContext(ReviewFields)
  return (field:string) => {
    const issue=issues.find(entry=>entry.field===field)
    return {
      'data-review-field':field,
      ...(issue && {'aria-invalid':true as const,'aria-description':issue.message}),
    }
  }
}

export function ReviewErrors({groups,ui,owner,go}:{
  groups:ReviewGroup[]; ui:Lang; owner:boolean; go:(group:ReviewGroup, issue:ReviewIssue)=>void
}) {
  const l=localize(ui)
  const count=groups.reduce((n,group)=>n+group.issues.length,0)
  const action=l('Pergi ke medan','Go to field','புலத்திற்குச் செல்')
  if (!count) return null
  return <section className={styles.errors}>
    <h3 role="alert">{count} {l('medan perlu disemak',count===1?'field needs attention':'fields need attention',count===1?'புலத்தைச் சரிபார்க்கவும்':'புலங்களைச் சரிபார்க்கவும்')}</h3>
    {groups.map(group=>{
      const name=group.name
      const editable=owner || group.tool==='theme' || group.selection?.kind==='story'
      return <section key={group.selection?.id || group.tool || group.image} className={styles.group}>
        <div className="fs-row">
          {group.image && <span className="fs-thumb"><Thumbnail src={group.image}/></span>}
          <strong>{name}</strong>
        </div>
        {group.issues.map(issue=><div className={styles.issue} key={issue.field}>
          {issue.image && <span className="fs-thumb"><Thumbnail src={issue.image}/></span>}
          <span>{issue.message}</span>
          {editable && <button className="fs-action" onClick={()=>go(group,issue)}
            aria-label={action+' · '+name+' · '+issue.message}>{action}</button>}
        </div>)}
        {!editable && <small>{l('Minta pemilik membetulkan medan ini.','Ask the owner to correct these fields.','இந்தப் புலங்களைத் திருத்த உரிமையாளரிடம் கேட்கவும்.')}</small>}
      </section>
    })}
  </section>
}
