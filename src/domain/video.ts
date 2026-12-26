/** 공유할 때 붙는 추적용 꼬리표 */
const TRACKING = /^(igsi|igsh|igshid|si|feature|fbclid|utm_.*)$/

/** 붙여 넣은 글에서 영상 주소를 꺼낸다. 공유 문구가 섞여 있어도 되고 추적용 꼬리표는 뗀다. 웹 주소가 아니면 null */
export function cleanVideoUrl(text: string): string | null {
  const t = text.trim()
  const found = /https?:\/\/\S+/i.exec(t)?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : null)
  if (!found) return null
  try {
    const url = new URL(found)
    if (!url.hostname.includes('.') || url.href.length > 2000) return null
    for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key)
    return url.href
  } catch {
    return null
  }
}

/** 버튼에 적을 영상 사이트 이름 */
export function videoSite(url: string): string {
  const host = new URL(url).hostname.replace(/^(www|m)\./, '')
  if (/(^|\.)instagram\.com$/.test(host)) return '인스타그램'
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) return '유튜브'
  if (/(^|\.)tiktok\.com$/.test(host)) return '틱톡'
  return host
}
