// #ifdef APP && VUE3-VAPOR
import { openNativeMailDraft } from '@mobile-core/external-links'
// #endif
export async function openReportMail(url:string):Promise<boolean>{
 if(!url.startsWith('mailto:'))return false
 // #ifdef APP && VUE3-VAPOR
 return openNativeMailDraft(url)
 // #endif
 // #ifdef H5
 window.location.href=url
 return true
 // #endif
 // #ifndef H5
 return false
 // #endif
}
