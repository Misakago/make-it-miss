// The short URLs have separate social cards. Switch to the corresponding
// experiment address before the common app reads the initial controls.
;(() => {
  const landing = new URL(window.location.href)
  const slug = landing.pathname.split('/')[2]
  if (slug !== 'dots' && slug !== 'miss') return
  const target = new URL('/five/', landing.origin)
  const params = target.searchParams
  const dots = slug === 'dots'
  params.set('v', dots ? '3' : '2')
  params.set(dots ? 'paint' : 'repair', '1')
  params.set('task', dots ? 'earbuds' : 'shoves')
  params.set('mode', 'standard')
  for (const key of dots ? ['lang','layout','contrast'] : ['lang']) {
    const value = landing.searchParams.get(key)
    if (value) params.set(key, value)
  }
  history.replaceState(history.state, '', target)
})()
