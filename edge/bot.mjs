// Only challenge this site's own host. Fail closed on missing credentials,
// wrong action, stale tokens, DNS errors or provider outages.
export async function human(env,url,action,challenge,ip) {
  if (typeof env.localCheck==='function') return env.localCheck(action,challenge)
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITEKEY || !env.HOSTS?.split(',').includes(url.hostname)) return false
  if (typeof challenge!=='string' || challenge.length<1 || challenge.length>2048) return false
  const body=new URLSearchParams({secret:env.TURNSTILE_SECRET,response:challenge})
  if(ip && ip!=='local') body.set('remoteip',ip)
  try {
    const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,
      signal:AbortSignal.timeout(10000),redirect:'error'
    })
    if (!response.ok) return false
    const result=await response.json()
    return result.success===true && result.hostname===url.hostname && result.action===action
  } catch { return false }
}
